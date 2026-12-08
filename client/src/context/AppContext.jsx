import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import api from '../api/api';
import { toast } from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import debounce from 'lodash.debounce'

const AppContext = createContext(undefined);

export function AppContextProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const projectsRequestIdRef = React.useRef(0);
  const [activeProject, setActiveProject] = useState(null);
  const [loadingActiveProject, setLoadingActiveProject] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [generatingProject, setGeneratingProject] = useState(false);
  const [activeFile, setActiveFile] = useState('/App.js');
  const [showCode, setShowCode] = useState(false);
  const pendingFileSaveRef = React.useRef(false);
  const latestFileSaveRef = React.useRef(null);
  const chatAbortControllerRef = React.useRef(null);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data } = await api.get('/api/auth/me');
        setUser(data?.user ?? null);
      } catch (err) {
        setUser(null);
      } finally {
        setLoadingUser(false);
      }
    };

    checkSession();
  }, []);

  const login = async (email, password) => {
    try {
      const { data } = await api.post('/api/auth/login', { email, password });
      setUser(data.user);
      toast.success('Welcome back!');
      navigate('/');
    } catch (err) {
      console.error('Login failed:', err);
      const errMsg = err?.response?.data?.error || 'Invalid email or password';
      toast.error(errMsg);
      throw new Error(errMsg);
    }
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
      setUser(null);
      setProjects([]);
      setActiveProject(null);
      toast.success('Logged out successfully');
      navigate('/login');
    } catch (err) {
      console.error('Logout failed:', err);
      toast.error('Logout failed');
    }
  };

  const loadProjects = useCallback(async () => {
    const requestId = ++projectsRequestIdRef.current;
    if (!user) {
      setProjects([]);
      setLoadingProjects(false);
      return;
    }

    try {
      const { data } = await api.get('/api/projects');
      if (requestId === projectsRequestIdRef.current) {
        setProjects(data || []);
      }
    } catch (err) {
      if (requestId === projectsRequestIdRef.current) {
        console.error('Failed to list projects:', err);
        toast.error('Failed to load projects list');
      }
    } finally {
      if (requestId === projectsRequestIdRef.current) {
        setLoadingProjects(false);
      }
    }
  }, [user]);

  const loadProject = useCallback(async (id, silent = false) => {
    if (!user) return;

    if (!silent) setLoadingActiveProject(true);

    try {
      const { data } = await api.get(`/api/projects/${id}`);
      setActiveProject(data);

      const files = Object.keys(data.files || {});
      if (files.length > 0) {
        setActiveFile((prev) => {
          if (files.includes(prev)) return prev;
          if (files.includes('/App.js')) return '/App.js';
          return files[0];
        });
      }
    } catch (err) {
      console.error('Failed to load project:', err);
      if (!silent) {
        toast.error('Failed to load project details');
        navigate('/');
      }
    } finally {
      if (!silent) setLoadingActiveProject(false);
    }
  }, [navigate, user]);

  const register = async (name, email, password) => {
    try {
      const { data } = await api.post('/api/auth/register', { name, email, password });
      setUser(data.user);
      toast.success('Account created successfully!');
      navigate('/');
    } catch (err) {
      console.error('Registration failed:', err);
      const errMsg = err?.response?.data?.error || 'Registration failed';
      toast.error(errMsg);
      throw new Error(errMsg);
    }
  };

  useEffect(() => {
    if (!activeProject?._id || !user) {
      setChatLoading(false);
      return;
    }

    const isOngoing = ['generating', 'pending', 'revising'].includes(activeProject.status);
    if (isOngoing) {
      setChatLoading(true);
      const interval = setInterval(() => {
        loadProject(activeProject._id, true);
      }, 2000);
      return () => clearInterval(interval);
    }

    setChatLoading(false);
  }, [activeProject?._id, activeProject?.status, loadProject, user]);

  const handleGenerate = useCallback(async (prompt) => {
    if (!user) return;
    setGeneratingProject(true);

    try {
      const { data } = await api.post('/api/projects', { prompt });
      toast.success('AI Agent is planning structure..');
      navigate(`/builder/${data._id}`);
    } catch (err) {
      console.error('Failed to generate project:', err);
      toast.error(err?.response?.data?.error || 'Failed to generate project');
    } finally {
      setGeneratingProject(false);
    }
  }, [navigate, user]);

  const handleDelete = useCallback(async (id) => {
    if (!user) return;

    projectsRequestIdRef.current += 1;
    try {
      await api.delete(`/api/projects/${id}`);
      projectsRequestIdRef.current += 1;
      setProjects((prev) => prev.filter((project) => String(project._id) !== String(id)));
      toast.success('Project deleted successfully.');
    } catch (err) {
      console.error('Failed to delete project:', err);
      toast.error('Failed to delete project');
    }
  }, [user]);

  const handleChat = useCallback(
  async (prompt) => {
    if (!activeProject || !user) {
      toast.error('Sign in and open a project before sending a message');
      return;
    }

    const optimisticMessage = {
      role: 'user',
      content: prompt,
      timestamp: new Date().toISOString(),
    };
    const previousMessageCount = (activeProject.messages || []).length;
    setActiveProject((prev) => prev ? {
      ...prev,
      messages: [...(prev.messages || []), optimisticMessage],
    } : prev);

    setChatLoading(true);
    const abortController = new AbortController();
    const requestId = crypto.randomUUID();
    chatAbortControllerRef.current = { abortController, requestId };

    try {
      const { data } = await api.post(
        `/api/projects/${activeProject._id}/chat`,
        { prompt, requestId },
        { signal: abortController.signal }
      );

      setActiveProject(data);

      if (data.errors && data.errors.length > 0) {
        toast.error(`${data.errors.length} revision patch(es) failed`);
      } else {
        toast.success(`Updated to version ${data.version}`);
      }
    } catch (err) {
      if (err.code === 'ERR_CANCELED') {
        await loadProject(activeProject._id, true);
        return;
      }

      console.error("Revision request failed:", err);
      await loadProject(activeProject._id, true);
      setActiveProject((prev) => {
        if (!prev) return prev;
        const alreadyPresent = (prev.messages || []).slice(previousMessageCount).some(
          (message) => message.role === 'user' && message.content === prompt
        );
        return alreadyPresent
          ? prev
          : { ...prev, messages: [...(prev.messages || []), optimisticMessage] };
      });

      toast.error(
        err?.response?.data?.error || "Revision request failed"
      );
    } finally {
      if (chatAbortControllerRef.current?.abortController === abortController) {
        chatAbortControllerRef.current = null
        setChatLoading(false);
      }
    }
  },
  [activeProject, loadProject, user]
);

const cancelChat = useCallback(async () => {
  if (!activeProject?._id) return

  const activeRequest = chatAbortControllerRef.current
  activeRequest?.abortController.abort()

  try {
    await api.post(`/api/projects/${activeProject._id}/chat/cancel`, {
      requestId: activeRequest?.requestId,
    })
    await loadProject(activeProject._id, true)
  } catch (error) {
    console.error('Failed to cancel AI revision:', error)
    toast.error('Could not confirm that the AI request was stopped')
  }
}, [activeProject?._id, loadProject])

const debouncedSave = React.useMemo(() => {
  return debounce(
    async (files, id) => {
      try {
        await api.put(`/api/projects/${id}/files`, { files })
        if (
          latestFileSaveRef.current?.id === id &&
          latestFileSaveRef.current.files === files
        ) {
          pendingFileSaveRef.current = false
        }
        return true
      } catch (error) {
        console.error('Failed to auto-save files:', error)
        toast.error('Failed to save code modifications')
        return false
      }
    },
    1000
  )
}, [])

useEffect(() => {
  const savePendingFiles = () => {
    const pendingSave = latestFileSaveRef.current
    if (!pendingFileSaveRef.current || !pendingSave) return

    const url = new URL(
      api.getUri({ url: `/api/projects/${pendingSave.id}/files` }),
      window.location.origin
    )
    fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({ files: pendingSave.files }),
    }).catch((error) => {
      console.error('Failed to save pending code modifications:', error)
    })
  }

  window.addEventListener('pagehide', savePendingFiles)
  return () => window.removeEventListener('pagehide', savePendingFiles)
}, [])

useEffect(() => {
  return () => {
    debouncedSave.cancel()
  }
}, [debouncedSave])

const updateProjectFiles = useCallback(
  async (files) => {
    if (!activeProject || !user) return
    setActiveProject((prev) => prev?._id === activeProject._id
      ? { ...prev, files }
      : prev)
    latestFileSaveRef.current = { files, id: activeProject._id }
    pendingFileSaveRef.current = true;
    debouncedSave(files, activeProject._id)
  },
  [activeProject, user, debouncedSave]
)

const flushProjectFileSave = useCallback(async () => {
  if (!pendingFileSaveRef.current) return
  pendingFileSaveRef.current = false
  const pendingSave = debouncedSave.flush()
  if (pendingSave && !(await pendingSave)) {
    throw new Error('Failed to save code modifications')
  }
}, [debouncedSave])

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        loadingUser,
        setLoadingUser,
        login,
        register,
        logout,
        projects,
        loadingProjects,
        activeProject,
        activeProjects: activeProject,
        loadingActiveProject,
        chatLoading,
        generatingProject,
        activeFile,
        showCode,
        setActiveFile,
        setShowCode,
        loadProjects,
        loadProject,
        handleGenerate,
        handleDelete,
        handleChat,
        cancelChat,
        updateProjectFiles,
        flushProjectFileSave
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within a AppContextProvider');
  }
  return context;
}
