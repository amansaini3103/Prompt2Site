import { randomUUID } from "node:crypto";
import { Project } from "../models/Project.js";
import { reviseProject } from "../services/ai.js";
import { applyOperations } from "../services/diff.js";
import { getRevisionPreservationError, isExplicitlyRemovingFile } from "../services/revisionGuard.js";

const activeChatRequests = new Map();

function isPlaceholderReplacement(operation, currentFiles, prompt) {
    if (!["create", "update"].includes(operation.op) || typeof operation.content !== "string") {
        return false;
    }

    const existingContent = currentFiles[operation.path]?.content;
    if (!existingContent) return false;

    const placeholderPattern = /\b(?:hello\s*,?\s*world|welcome to react|vite\s*\+\s*react|edit src\/app\.(?:js|jsx) and save|your app starts here)\b/i;
    const isPlaceholder = placeholderPattern.test(operation.content);
    const isExplicitlyRequested = placeholderPattern.test(prompt);

    return isPlaceholder &&
        !isExplicitlyRequested &&
        existingContent.trim().length >= 600 &&
        operation.content.trim().length < existingContent.trim().length * 0.5;
}

function getProjectCodeSize(files) {
    return Object.values(files).reduce((size, file) => size + (file?.content?.length || 0), 0);
}

function isExplicitProjectReduction(prompt) {
    return /\b(?:start over|from scratch|replace (?:the )?(?:entire|whole) (?:website|site|project)|rebuild (?:the )?(?:entire|whole) (?:website|site|project)|simplify (?:the )?(?:entire|whole) (?:website|site|project)|make (?:it|the website|the site) minimal|create a minimal (?:website|site|project))\b/i.test(prompt);
}

export function buildManifest(files){
    const manifest = []
    for(const [path,entry ] of Object.entries(files)){
        manifest.push({path,hash:entry.hash,size:entry.content.length})
    }
    return manifest;
}
//POST/api/porjects/:id/chat
//send a revision prompt and return updated project.
export async function chat(req,res){
    const {prompt, requestId = randomUUID()} = req.body;
    if(!prompt || typeof prompt !== "string"){
        res.status(400).json({
            error:"prompt is required"
        });
        return;
    }
    if(!req.user){
        res.status(401).json({error:"Unautorized"});
        return;
    }
    const project = await Project.findOne({_id:req.params.id,owner:req.user.userId});
    if(!project){
        res.status(404).json({error:"Project not found"});
        return;
    }
    if (activeChatRequests.has(String(project._id))) {
        res.status(409).json({error:"A revision request is already in progress"});
        return;
    }

    const abortController = new AbortController();
    const projectId = String(project._id);
    const activeRequest = {requestId, abortController};
    activeChatRequests.set(projectId, activeRequest);
    req.on("aborted", () => abortController.abort());
    res.on("close", () => {
        if (!res.writableEnded) abortController.abort();
    });

    try{
        project.status = "revising";
        project.messages.push({role:"user",content:prompt,timestamp:new Date()});
        await project.save();
        if (abortController.signal.aborted) {
            throw new Error("AI revision request was canceled");
        }
        //Build compact manifest (path+hash+size) instead of sending all code
        const manifest = buildManifest(project.files);
        //Include all file contents so the Ai CAN DO ACCURATEE SERARCH/replace
        const relevantFiles = {}
        for (const [path,entry] of Object.entries(project.files)){
            relevantFiles[path]= entry.content
        }
        //Recent messages for context(last 4 max)
        const recentMessages = project.messages.slice(-4).map((m)=>({
            role: m.role,
            content: m.content,
        }))
        console.log(
            `[AI] Revising project ${project._id}: "${prompt.slice(0,80)}..."`+
        `(${manifest.length} files,manifest ~${JSON.stringify(manifest).length}chars)`,
        )
        let result;
        let updatedFiles;
        let applied;
        let errors;
        let preservationError = "";
        let ignoredDeletes = [];
        for (let attempt = 0; attempt < 2; attempt++) {
            result = await reviseProject(
                prompt,
                manifest,
                relevantFiles,
                recentMessages,
                abortController.signal,
                preservationError
            )
            if (abortController.signal.aborted) {
                throw new Error("AI revision request was canceled");
            }
            const placeholderOperation = result.operations.find((operation) =>
                isPlaceholderReplacement(operation, project.files, prompt)
            );
            if (placeholderOperation) {
                throw new Error(
                    `The AI returned a placeholder page for ${placeholderOperation.path}. Your existing website was left unchanged; please retry your request.`
                );
            }
            console.log(`[AI] Fot ${result.operations.length} operations:${result.description}`);
            const operations = attempt === 1
                ? result.operations.filter((operation) => {
                    if (
                        operation.op !== "delete" ||
                        isExplicitlyRemovingFile(prompt, operation.path)
                    ) {
                        return true;
                    }

                    ignoredDeletes.push(operation.path);
                    console.warn(`[Revision] Ignoring unrequested delete for ${operation.path}`);
                    return false;
                })
                : result.operations;
            ({files:updatedFiles,applied,errors} = applyOperations(project.files,operations));
            if(errors.length>0){
                console.warn(`[Diff] Errors applying operations:`,errors);
                throw new Error(`Revision was not applied: ${errors.join("; ")}`);
            }

            preservationError = getRevisionPreservationError(
                project.files,
                updatedFiles,
                prompt
            );
            if (!preservationError) break;
            if (attempt === 1) {
                console.warn(
                    `[Revision] Applying non-destructive operations despite preservation warning: ${preservationError}`
                );
                break;
            }

            console.warn(`[Revision] Retrying after preservation check failed: ${preservationError}`);
        }
        if (ignoredDeletes.length > 0 && applied.length === 0) {
            throw new Error(
                `No changes were applied because the AI only proposed removing existing files without being asked: ${ignoredDeletes.join(", ")}.`
            );
        }

        const originalCodeSize = getProjectCodeSize(project.files);
        const revisedCodeSize = getProjectCodeSize(updatedFiles);
        if (
            originalCodeSize >= 5000 &&
            revisedCodeSize < originalCodeSize * 0.3 &&
            !isExplicitProjectReduction(prompt)
        ) {
            throw new Error(
                "The AI proposed replacing most of the existing website. Your project was left unchanged; please retry with a more specific request."
            );
        }
        //Updat project in Db
        project.files = updatedFiles;
        project.markModified("files");
        if(applied.length > 0){
            project.version +=1;
        }
        project.status = "completed";
        project.messages.push({
            role:"assistant",
            content:result.description +
                (ignoredDeletes.length > 0
                    ? `\n\nKept existing files because their removal was not requested: ${ignoredDeletes.join(", ")}.`
                    : "") +
                (errors.length>0?`\n\nSome operations failed: ${errors.join(", ")}`:""),
        })
        await project.save();
        //Return updated project
        const filesObj = {};
        for(const [path,entry] of Object.entries(project.files)){
            filesObj[path] = entry.content;
        }
        res.json({
            _id:project._id,
            name:project.name,
            description:project.description,
            files:filesObj,
            messages:project.messages,
            version:project.version,
            status:project.status,
            applied,
            errors,
            aiDescription:result.description,
        })

    }catch(err){
        if (abortController.signal.aborted) {
            await Project.updateOne(
                {_id:project._id, status:"revising"},
                {$set:{status:"completed"}}
            );
            return;
        }

        console.error(`[AI revision Error] ${err.message}`);
        project.status = "completed";
        project.messages.push({
            role:"assistant",
            content:`I couldn't apply that change: ${err.message}`,
        });
        await project.save();
        res.status(500).json({error:err.message || "Failed to process revision request"});
    } finally {
        if (activeChatRequests.get(projectId) === activeRequest) {
            activeChatRequests.delete(projectId);
        }
    }
}

export async function cancelChat(req, res) {
    if (!req.user) {
        res.status(401).json({error:"Unauthorized"});
        return;
    }

    const project = await Project.findOne({
        _id:req.params.id,
        owner:req.user.userId,
    });
    if (!project) {
        res.status(404).json({error:"Project not found"});
        return;
    }

    const projectId = String(project._id);
    const activeRequest = activeChatRequests.get(projectId);
    const {requestId} = req.body || {};
    if (activeRequest && requestId && activeRequest.requestId !== requestId) {
        res.status(409).json({error:"A different revision request is active"});
        return;
    }

    activeRequest?.abortController.abort();
    await Project.updateOne(
        {_id:project._id, owner:req.user.userId, status:"revising"},
        {$set:{status:"completed"}}
    );

    res.json({success:true,canceled:Boolean(activeRequest)});
}