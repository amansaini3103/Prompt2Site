import path from "node:path";

function resolveProjectImport(sourcePath, specifier, files) {
    if (!specifier.startsWith(".")) return null;

    const resolvedPath = path.posix.normalize(
        path.posix.join(path.posix.dirname(sourcePath), specifier)
    );
    const candidates = [
        resolvedPath,
        ...[".js", ".jsx", ".ts", ".tsx", ".css"].map((extension) => `${resolvedPath}${extension}`),
        ...["index.js", "index.jsx", "index.ts", "index.tsx"].map((indexFile) =>
            path.posix.join(resolvedPath, indexFile)
        ),
    ];

    return candidates.find((candidate) => files[candidate]) || null;
}

function getReferencedFiles(files) {
    const referencedFiles = new Set();
    const importPattern = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\()\s*["']([^"']+)["']/g;

    for (const [sourcePath, file] of Object.entries(files)) {
        let match;
        while ((match = importPattern.exec(file.content || "")) !== null) {
            const resolvedPath = resolveProjectImport(sourcePath, match[1], files);
            if (resolvedPath) referencedFiles.add(resolvedPath);
        }
    }

    return referencedFiles;
}

export function isExplicitlyRemovingFile(prompt, filePath) {
    const fileName = path.posix.basename(filePath).replace(/\.[^.]+$/, "");
    const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const action = "(?:remove|delete|drop|eliminate|omit)";
    const separator = "[^.!?\\n]{0,60}";

    return new RegExp(`\\b${action}\\b${separator}\\b${escapedName}\\b`, "i").test(prompt) ||
        new RegExp(`\\b${escapedName}\\b${separator}\\b${action}\\b`, "i").test(prompt);
}

export function getRevisionPreservationError(originalFiles, revisedFiles, prompt) {
    for (const filePath of Object.keys(originalFiles)) {
        if (!revisedFiles[filePath] && !isExplicitlyRemovingFile(prompt, filePath)) {
            return `The revision tried to remove ${filePath} without being asked. Your existing project was left unchanged.`;
        }
    }

    const previouslyReferenced = getReferencedFiles(originalFiles);
    const stillReferenced = getReferencedFiles(revisedFiles);
    for (const filePath of previouslyReferenced) {
        if (!stillReferenced.has(filePath) && !isExplicitlyRemovingFile(prompt, filePath)) {
            return `The revision disconnected ${filePath} from the project without being asked. Your existing project was left unchanged.`;
        }
    }

    return null;
}
