import express from "express";
import "dotenv/config";
import cors from "cors";
import cookieParser from "cookie-parser";
import {connectToDatabase} from "./config/db.js"
import projectRouter from "./routes/projectRoutes.js"
import authRouter from "./routes/authRoutes.js";
import dns from "node:dns";
dns.setServers(['8.8.8.8','8.8.8.4']);
const app= express();
await connectToDatabase()
 app.use(cors({origin: process.env.ORIGINS.split(","),credentials:true}))
 app.use(cookieParser())
 app.use(express.json({limit:"15mb"}))
 
 app.get("/",(req,res)=>res.send(
    "Server is Live!"
 ))
 app.use('/api/auth',authRouter)
 app.use("/api/projects",projectRouter)
 app.use((err,_req,res,_next)=>{
    console.error(`[Error]${err.message}`);
    res.status(err.status || 500).json({error:err.message})
 })

//  const port = process.env.PORT || 3000;

//  app.listen(port,()=> console.log(`Server is running on port ${port}`))

 const port = Number(process.env.PORT) || 3000;

const server = app.listen(port, "127.0.0.1", () => {
    console.log("Server listening address:", server.address());
});

server.on("error", (err) => {
    console.error("Server listen error:", err);
});

server.on("close", () => {
    console.log("Server closed!");
});