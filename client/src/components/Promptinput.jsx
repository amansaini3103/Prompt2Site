import React, { useEffect, useRef, useState } from 'react'
import { ArrowRightIcon, CloudUploadIcon, Loader2Icon, MicIcon, SquareIcon } from 'lucide-react'

const PromptInput = ({ onSubmit, onCancel, loading = false, placeholder = 'Describe the website you want to build...', large = false, autoFocus = false, variant = 'default' }) => {
    const [value, setValue] = useState('')
    const textareaRef = useRef(null)

    useEffect(() => {
        if (autoFocus && textareaRef.current) {
            textareaRef.current.focus()
        }
    }, [autoFocus])

    const handleSubmit = (e) => {
        if (e) e.preventDefault()
        const trimmed = value.trim()
        if (!trimmed || loading) return
        onSubmit(trimmed)
        setValue('')
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            handleSubmit(e)
        }
    }

    if (variant === 'glass') {
        return (
            <form onSubmit={handleSubmit} className='mx-w-2xl w-full bg-white/10 backdrop-blur-xl rounded-xl ring-1 ring-white/25 focus-within:ring-white/30 overflow-hidden mt-6 transition'>
                <textarea
                    ref={textareaRef}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={placeholder}
                    disabled={loading}
                    rows={3}
                    className='w-full p-4 pb-3 resize-none placeholder:text-white/60 outline-none bg-transparent text-white text-base'
                />
                <div className='flex items-center justify-between pb-3 px-3 gap-2'>
                    <label htmlFor="file" className="border border-white/20 text-white/80 hover:text-white hover:border-white/30 p-1.5 rounded-md cursor-pointer flex items-center justify-center">
                        <input type="file" id="file" hidden />
                        <CloudUploadIcon size={18} />
                    </label>
                    <div className='flex items-center justify-end gap-2'>
                        <button type='button' className="flex items-center justify-center p-1 text-white/70 hover:text-white cursor-pointer">
                            <MicIcon size={18} />
                        </button>
                        <button
                            type={loading ? 'button' : 'submit'}
                            onClick={loading ? onCancel : undefined}
                            disabled={loading ? !onCancel : !value.trim()}
                            aria-label={loading ? 'Stop request' : 'Send message'}
                            title={loading ? 'Stop request' : 'Send message'}
                            className="flex items-center justify-center p-1.5 rounded-full bg-red-600 text-white hover:bg-red-700 disabled:opacity-40 cursor-pointer"
                        >
                            {loading ? (onCancel ? <SquareIcon size={14} fill="currentColor" /> : <Loader2Icon size={18} className="animate-spin" />) : <ArrowRightIcon size={18} />}
                        </button>
                    </div>
                </div>
            </form>
        )
    }

    return (
        <div className={`bg-white border border-zinc-200 rounded-xl flex items-end gap-2 focus-within:ring-1 focus-within:ring-zinc-300 transition ${large ? 'p-4' : 'p-3'}`}>
            <textarea
                ref={textareaRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                disabled={loading}
                rows={large ? 5 : 1}
                className={`flex-1 bg-transparent border-none outline-none resize-none text-zinc-900 placeholder:text-zinc-400 ${large ? 'text-base' : 'text-sm'}`}
            />
            <button
                onClick={loading && onCancel ? onCancel : () => handleSubmit()}
                disabled={loading ? !onCancel : !value.trim()}
                aria-label={loading ? 'Stop request' : 'Send message'}
                title={loading ? 'Stop request' : 'Send message'}
                className='inline-flex items-center justify-center bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-40 cursor-pointer rounded-full shrink-0'
                style={{ width: large ? 36 : 24, height: large ? 36 : 24 }}
            >
                {loading ? (onCancel ? <SquareIcon size={large ? 14 : 11} fill="currentColor" /> : <Loader2Icon size={large ? 20 : 15} className="animate-spin" />) : <ArrowRightIcon size={large ? 20 : 15} />}
            </button>
        </div>
    )
}

export { PromptInput }
export default PromptInput