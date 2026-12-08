import {createOpenAI} from '@ai-sdk/openai'
import { generateObject, NoObjectGeneratedError } from 'ai';
import pMap from "p-map";
import { FileCodeSchema, FilePlanSchema, RevisionResultSchema } from './aiSchemas.js';
import { buildFileCodeSystem, FILE_PLAN_SYSTEM, REVISE_SYSTEM } from './prompts.js';
import { el } from 'zod/v4/locales';
import { normalizeContent } from './contentNormalizer.js';
import { validateAndFixCode, validateRevisionContent } from './codeValidator.js';

// --- OpenRouter Model Client Setup ---
const MODEL = process.env.OPEN_ROUTER_MODEL || process.env.OPENROUTER_MODEL || "openrouter/free";
const MAX_CONCURRENCY = parseInt(process.env.AI_MAX_CONCURRENCY || "6", 10)
console.log(`[AI] Using OpenRouter model: ${MODEL}`);

const openrouter = createOpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
})

const model = openrouter(MODEL);

export function extractJsonObject(text) {
    for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start + 1)) {
        let depth = 0;
        let inString = false;
        let escaped = false;

        for (let end = start; end < text.length; end++) {
            const char = text[end];

            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (char === "\\") {
                    escaped = true;
                } else if (char === '"') {
                    inString = false;
                }
                continue;
            }

            if (char === '"') {
                inString = true;
            } else if (char === "{") {
                depth++;
            } else if (char === "}" && --depth === 0) {
                const candidate = text.slice(start, end + 1);
                try {
                    const parsed = JSON.parse(candidate);
                    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                        return candidate;
                    }
                } catch {
                    break;
                }
            }
        }
    }

    return null;
}

// Generate a single file's code
async function generateSingleFile(file, allFiles, prompt, alreadyGeneratedFiles, previousError){
     const system = buildFileCodeSystem(allFiles, alreadyGeneratedFiles);

     const retryGuidance = previousError
        ? `\n\nYour previous attempt for this file failed validation: ${previousError}\nCorrect the syntax error and return the complete valid file.`
        : "";
     const userMsg = `Project: ${prompt}\n\nWrite the complete code for: ${file.path}\nPurpose: ${file.description}${retryGuidance}`;

     console.log(`[AI] Creating file: ${file.path}...`);
     const { object } = await generateObject({
        model,
        schema: FileCodeSchema,
        system,
        prompt: userMsg,
        maxRetries: 2,
     })

     let code = normalizeContent(object.code);

     if(code.trim().length === 0){
        throw new Error("Generated code is empty after normalization");
     }

     // Apply post-generation validation and auto-fixing
     const validation = validateAndFixCode(code, file.path, {allPlannedFiles: allFiles});

     code = validation.code;

     if(validation.warnings.length > 0){
        console.log(`[Validator] Code adjustments for ${file.path}:\n  - ${validation.warnings.join("\n  - ")}`);
     }

     console.log(`[AI] Created file: ${file.path} (${code.length} chars)`);
     return {path: file.path, code}
}

// Generate project files: plan first, then build files in order with fallback retries
export async function generateProject(prompt, callbacks){
    // Phase 1: Plan
    console.log(`[AI] Phase 1: Planning file structure for: "${prompt.slice(0,80)}..."`);
    const { object: plan } = await generateObject({
        model,
        schema: FilePlanSchema,
        system: FILE_PLAN_SYSTEM,
        prompt: `Plan a React website for: ${prompt}`,
        maxRetries: 2,
    });

    if(!plan.files.find((f)=> f.path === "/App.js")){
        plan.files.unshift({
            path: "/App.js",
            description: "Main application entry point",
            exports: "default App",
            imports: ["./styles.css"],
        })
    }

    if(!plan.files.find((f)=> f.path === "/styles.css")){
        plan.files.push({
             path: "/styles.css",
            description: "Global CSS: Google Font import, keyframe animations, utility classes",
            exports: "none",
            imports: [],
        })
    }

    if(callbacks?.onPlan){
        await callbacks.onPlan(plan)
    }

    console.log(`[AI] Phase 2: Generating ${plan.files.length} files in parallel (concurrency=${MAX_CONCURRENCY}): ${plan.files.map((f)=> f.path).join(", ")}`);


    const files = {};
    let pendingFiles = plan.files.map((f)=>({...f}));
    const retryErrors = new Map();

    const maxRetryRounds = 2;

    for (let round = 0; round <= maxRetryRounds; round++) {
        if(pendingFiles.length === 0) break;

        if(round > 0){
            console.log(
                `[AI] Retry round ${round}/${maxRetryRounds} for ${pendingFiles.length} failed files: ${pendingFiles.map((f) => f.path).join(", ")}`,
            );
        }

        const results = await pMap(
            pendingFiles,
            async (file) => {
                try {
                    if (callbacks?.onFileStart){
                        await callbacks.onFileStart(file.path)
                    }

                    const singleResult = await generateSingleFile(
                        file,
                        plan.files,
                        prompt,
                        files,
                        retryErrors.get(file.path)
                    )

                    if(callbacks?.onFileComplete){
                        await callbacks.onFileComplete(file.path, singleResult.code)
                    }
                    return {success: true, file, result: singleResult }
                } catch (err) {
                    return { success: false, file, error: err };
                }
            },
            {concurrency: MAX_CONCURRENCY},
        )

         const failedFiles = [];
         for (const entry of results) {
            if (entry.success) {
                const { path, code } = entry.result;
                files[path.startsWith("/") ? path : "/" + path] = code;
            }else{
                console.warn(`[AI] File ${entry.file.path} failed in round ${round}: ${entry.error?.message || entry.error}`);
                retryErrors.set(entry.file.path, entry.error?.message || String(entry.error));
                failedFiles.push(entry.file)
            }
         }
         pendingFiles = failedFiles;
    }

    if(pendingFiles.length > 0){
        const failures = pendingFiles
            .map((file) => `${file.path}: ${retryErrors.get(file.path)}`)
            .join("; ");
        throw new Error(
            `Failed to generate valid code for ${pendingFiles.length} file(s) after ${maxRetryRounds + 1} attempts: ${failures}`
        );
    }

    if(!files["/App.js"]){
        throw new Error("AI did not generate /App.js entry point");
    }

    return {files, description: plan.projectDescription}
}

export async function reviseProject(prompt, manifest, relevantFiles, recentMessages, abortSignal, retryGuidance = ""){
    const contextParts = [];

    contextParts.push("## Current Project Files (manifest)");
    contextParts.push("```");
    for (const f of manifest) {
        contextParts.push(`${f.path} (${f.hash}, ${f.size}B)`)
    }
    contextParts.push("```");

    if(Object.keys(relevantFiles).length > 0){
        contextParts.push("\n## File Contents (for reference)");
        for (const [path, content] of Object.entries(relevantFiles)) {
        contextParts.push(`\n### ${path}\n\`\`\`\n${content}\n\`\`\``)
    }
    }

    if(recentMessages.length > 0){
        contextParts.push("\n## Recent Conversation");
        for (const msg of recentMessages.slice(-3)) {
        contextParts.push(`${msg.role}: ${msg.content}`)
    }
    }

    contextParts.push(`\n## Revision Request\n${prompt}`);

    if (retryGuidance) {
        contextParts.push(
            `\n## Required Correction\nThe previous revision was rejected: ${retryGuidance}\n` +
            "Try the requested feature again. Preserve every existing file and its imports. " +
            "Modify an existing file with a complete-file update instead of deleting it. Only delete a file if the user explicitly requested that file's removal."
        );
    }

    console.log("[AI] Revising project...");

    let rawParsed;
    try {
        ({ object: rawParsed } = await generateObject({
            model,
            schema: RevisionResultSchema,
            system: REVISE_SYSTEM,
            prompt: contextParts.join("\n"),
            repairText: ({ text }) => extractJsonObject(text),
            maxRetries: 2,
            abortSignal,
        }));
    } catch (error) {
        if (NoObjectGeneratedError.isInstance(error)) {
            if (error.message.includes("could not parse")) {
                throw new Error(
                    `AI model "${MODEL}" returned invalid JSON for the revision. Configure OPEN_ROUTER_MODEL to use a model that supports structured JSON output.`,
                    { cause: error }
                );
            }
            if (error.message.includes("schema")) {
                throw new Error(
                    "AI returned invalid revision operations. Updates and creates must include complete file content; updates cannot use search/replace patches.",
                    { cause: error }
                );
            }
        }
        throw error;
    }

    if(rawParsed && Array.isArray(rawParsed.operations)){
        const operations = rawParsed.operations.map((op)=>{
            if(!op || typeof op !== "object") return op;

            const normalizedOp = {...op};
            let opStr = String(normalizedOp.op || "").trim().toLowerCase();

            if(["create", "add", "new"].includes(opStr)) normalizedOp.op = "create";
            else if (["update", "edit", "modify", "patch"].includes(opStr)) normalizedOp.op = "update";
            else if (["delete", "remove", "del", "rm"].includes(opStr)) normalizedOp.op = "delete";

            if(normalizedOp.path && typeof normalizedOp.path === "string" && !normalizedOp.path.startsWith("/")){
                normalizedOp.path = "/" + normalizedOp.path;
            }

            if (typeof normalizedOp.content === "string") normalizedOp.content = normalizeContent(normalizedOp.content);

            if (normalizedOp.op === "create" && normalizedOp.content){
                const validation = validateRevisionContent(normalizedOp.content, normalizedOp.path, "create");
                normalizedOp.content = validation.content;
                if(validation.warnings.length > 0){
                    console.log(`[Validator] Revision Create adjustments for ${normalizedOp.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                }
            }else if(normalizedOp.op === "update" && typeof normalizedOp.content === "string"){
                 const validation = validateRevisionContent(normalizedOp.content, normalizedOp.path, "update");
                 normalizedOp.content = validation.content;
                 if(validation.warnings.length > 0){
                    console.log(`[Validator] Revision Update adjustments for ${normalizedOp.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                 }
            }
            return normalizedOp;
        })
        return {...rawParsed, operations};
    }
    return rawParsed;
}