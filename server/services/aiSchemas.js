import { z } from "zod";


export const GenerationResultSchema = z.object({
    files: z.record(z.string(),  z.string()),
    description: z.string().default('Generated project')
})

const CreateFileOpSchema = z.object({
    op: z.literal("create"),
    path: z.string().min(1),
    content: z.string().min(1),
})

const UpdateFileContentOpSchema = z.object({
    op: z.literal("update"),
    path: z.string().min(1),
    content: z.string().min(1),
})

const DeleteFileOpSchema = z.object({
    op: z.literal("delete"),
    path: z.string().min(1),
})

export const FileOpSchema = z.union([
    CreateFileOpSchema,
    UpdateFileContentOpSchema,
    DeleteFileOpSchema,
])

export const RevisionResultSchema = z.object({
    operations: z.array(FileOpSchema),
    description: z.string().default('Applied revisions')
})

export const FilePlanSchema = z.object({
    files: z.array(
        z.object({
            path: z.string(),
            description: z.string(),
            exports: z.string().optional().default(""),
            imports: z.array(z.string()).optional().default([]),
        })
    ),
    projectName: z.string().default('Generated Project'),
    projectDescription: z.string().default('A React project')
})

export const FileCodeSchema = z.object({
    code: z.string(),
})