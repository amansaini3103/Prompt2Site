import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  createProject,
  gePublicProject as getPublicProject,
  listProject,
  getProject,
  deleteProject,
  updateProjectFiles,
  PublishProjectFiles as publishProjectFiles,
} from "../controllers/ProjectController.js";
import { chat, cancelChat } from "../controllers/chatController.js";

const projectRouter = Router();

projectRouter.get("/public/:id", getPublicProject);

projectRouter.use(authMiddleware);

projectRouter.post("/", createProject);
projectRouter.get("/", listProject);
projectRouter.get("/:id", getProject);
projectRouter.delete("/:id", deleteProject);
projectRouter.put("/:id/files", updateProjectFiles);
projectRouter.post("/:id/publish", publishProjectFiles);

//Chat
projectRouter.post("/:id/chat/cancel", cancelChat);
projectRouter.post("/:id/chat",chat)

export default projectRouter;