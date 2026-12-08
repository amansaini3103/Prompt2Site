import React, { useEffect, useState } from 'react'
import Loading from "../components/Loading"
import BuilderHeader from '../components/BuilderHeader'
import ChatPanel from '../components/ChatPanel'
import FileExplorer from '../components/FileExplorer'
import { FolderTreeIcon, MessageSquareIcon } from 'lucide-react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAppContext } from '../context/AppContext'
import PreviewPanel from '../components/PreviewPanel'
import AgentProgressDashboard from '../components/AgentProgressDashboard'
import PublishModal from '../components/PublishModal'
import api from '../api/api'
import { exportProjectZip } from '../utils/exportProject'
import { toast } from 'react-hot-toast'

const BuilderPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const [leftTab, setLeftTab] = useState("chat")
  const [publishing, setPublishing] = useState(false)
  const [publishUrl, setPublishUrl] = useState(null)
  const { activeProject, loadingActiveProject, activeFile, showCode, setActiveFile, setShowCode, loadProject, logout, chatLoading, handleChat, cancelChat, updateProjectFiles, flushProjectFileSave } = useAppContext()
  

  useEffect(() => {
    if (!id) return
    loadProject(id)
  }, [id, loadProject])

  useEffect(() => {
    if (!id || !activeProject) return
    if (activeProject.status === "pending" || activeProject.status === "generating") {
      const interval = setInterval(() => {
        loadProject(id, true)
      }, 1500)
      return () => clearInterval(interval)
    }
  }, [id, loadProject, activeProject])


  const handlePublish = async () => {
    if(!id){
      return;
    }
    setPublishing(true)
    try{
      await api.post(`/api/projects/${id}/publish`)
      const url = `${window.location.origin}/publish/${id}`
      setPublishUrl(url)
      toast.success("Website published successfully")

    }catch(error){
      console.log("Publish failed", error);
      toast.error(error?.response?.data?.error||"Publish failed");
    }finally{
      setPublishing(false)
    }
  }

  const handleDownload = () => {
    // implement download/export logic here
    if(!activeProject) return;
    exportProjectZip(activeProject)
  }

  const handleOpenPreview = async () => {
    if (!id) return
    const previewWindow = window.open('about:blank', '_blank')
    if (!previewWindow) {
      toast.error('Allow pop-ups to open the preview')
      return
    }

    try {
      await flushProjectFileSave()
      previewWindow.location.href = `/preview/${id}`
    } catch (error) {
      console.error('Failed to save project before opening preview:', error)
      previewWindow.close()
    }
  }

  if (loadingActiveProject || !activeProject) {
    return <Loading />
  }

  return (
    <div className="h-screen flex flex-col bg-white overflow-hidden text-zinc-900 relative">
      <BuilderHeader
        projectName={activeProject.name}
        version={activeProject.version}
        showCode={showCode}
        publishing={publishing}
        onToggleShowCode={() => setShowCode(!showCode)}
        onOpenPreview={handleOpenPreview}
        onPublish={handlePublish}
        onDownload={handleDownload}
        onBack={() => navigate("/")}
        onLogout={logout}
      />
      {/* Main Layout */}
      <div className="flex-1 flex overflow-hidden">

        {/* Left Sidebar */}
        <div className="w-[320px] shrink-0 flex flex-col border-r border-zinc-200 bg-white">

          {/* Sidebar Tabs */}
          <div className="flex border-b border-zinc-100">
            <button
              onClick={() => setLeftTab("chat")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium cursor-pointer ${leftTab === "chat"
                  ? "text-zinc-900 border-b-2 border-zinc-900"
                  : "text-zinc-400 hover:text-zinc-700"
                }`}
            ><MessageSquareIcon size={13} />Message</button>
            <button
              onClick={() => setLeftTab("files")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium cursor-pointer ${leftTab === "files"
                  ? "text-zinc-900 border-b-2 border-zinc-900"
                  : "text-zinc-400 hover:text-zinc-700"
                }`}
            >
              <FolderTreeIcon size={13} /> Files
            </button>
          </div>
            {/*Sidebar Content*/} 
            <div className="flex-1 overflow-hidden">
              {
                leftTab==='chat'?( <ChatPanel message={activeProject.messages} onSend={handleChat} onCancel={cancelChat} loading={chatLoading}/>):(<FileExplorer files={activeProject.files} activeFile={activeFile} onFileSelect={(path)=>{
                  setActiveFile(path);
                  setShowCode(true)
                }}/>)
              }
              </div>   
        </div>
        <div className="flex-1 overflow-hidden">
          {activeProject.status === "pending" || activeProject.status === "generating" || activeProject.status === "failed" ? (
            <AgentProgressDashboard project={activeProject}/>
          ) : (
            <PreviewPanel
              project={activeProject}
              activeFile={activeFile}
              showCode={showCode}
              onFilesChange={updateProjectFiles}
            />
          )}

        </div>

      </div>

          {publishUrl && <PublishModal publishUrl={publishUrl} onClose={()=>setPublishUrl(null)}/>}
    </div>
  )
}

export default BuilderPage