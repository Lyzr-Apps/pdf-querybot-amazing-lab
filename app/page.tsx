'use client'

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { KnowledgeBaseUpload } from '@/components/KnowledgeBaseUpload'
import { callAIAgent } from '@/lib/aiAgent'
import type { NormalizedAgentResponse } from '@/lib/aiAgent'
import { cn } from '@/lib/utils'

// Agent Configuration
const AGENT_ID = "697d112cd36f070193f5c74c"
const RAG_ID = "697d1111fd1daac38e53c17b"

// TypeScript interfaces from actual test response
interface SourceItem {
  document?: string
  page?: number
  excerpt?: string
}

interface SearchResult {
  answer: string
  sources: SourceItem[]
  summary: string
  confidence: 'low' | 'medium' | 'high'
  missing_info?: string
}

interface SearchResponse {
  status: 'success' | 'error'
  result: SearchResult
  metadata: {
    agent_name: string
    timestamp: string
    documents_searched: number
  }
}

interface Message {
  id: string
  type: 'user' | 'agent'
  content: string
  response?: SearchResponse
  timestamp: Date
}

// Inline components
function ConfidenceBadge({ confidence }: { confidence: 'low' | 'medium' | 'high' }) {
  const colors = {
    low: 'bg-red-100 text-red-800 border-red-200',
    medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    high: 'bg-green-100 text-green-800 border-green-200'
  }

  return (
    <Badge variant="outline" className={cn('text-xs font-medium', colors[confidence])}>
      {confidence.toUpperCase()} CONFIDENCE
    </Badge>
  )
}

function SourceCard({ source, index }: { source: SourceItem; index: number }) {
  const [isExpanded, setIsExpanded] = useState(false)

  if (!source.document && !source.excerpt) return null

  return (
    <div className="border rounded-lg p-3 bg-gray-50">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-start justify-between w-full text-left"
      >
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-blue-900">
              [{source.document || 'Unknown'}
              {source.page !== undefined && `, p.${source.page}`}]
            </span>
          </div>
          {isExpanded && source.excerpt && (
            <p className="mt-2 text-sm text-gray-700 whitespace-pre-wrap">
              {source.excerpt}
            </p>
          )}
        </div>
        <svg
          className={cn('h-4 w-4 text-gray-500 transition-transform ml-2 flex-shrink-0', isExpanded && 'rotate-180')}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    </div>
  )
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.type === 'user'

  if (isUser) {
    return (
      <div className="flex justify-end mb-4">
        <div className="max-w-2xl bg-blue-600 text-white rounded-2xl rounded-tr-sm px-4 py-3">
          <p className="text-sm">{message.content}</p>
        </div>
      </div>
    )
  }

  const response = message.response
  if (!response) return null

  return (
    <div className="flex justify-start mb-6">
      <div className="max-w-3xl space-y-3">
        <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <ConfidenceBadge confidence={response.result.confidence} />
            {response.metadata?.documents_searched !== undefined && (
              <span className="text-xs text-gray-500">
                {response.metadata.documents_searched} documents searched
              </span>
            )}
          </div>

          {response.status === 'error' || response.result.confidence === 'low' ? (
            <div className="space-y-2">
              <p className="text-sm text-gray-800">{response.result.answer}</p>
              {response.result.missing_info && (
                <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <p className="text-xs font-semibold text-yellow-900 mb-1">Missing Information:</p>
                  <p className="text-xs text-yellow-800">{response.result.missing_info}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-gray-800 leading-relaxed">{response.result.answer}</p>

              {response.result.summary && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-xs font-semibold text-blue-900 mb-1">Summary:</p>
                  <p className="text-xs text-blue-800">{response.result.summary}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {response.result.sources && response.result.sources.length > 0 && (
          <div className="space-y-2 ml-4">
            <p className="text-xs font-semibold text-gray-700">Sources:</p>
            {response.result.sources.map((source, idx) => (
              <SourceCard key={idx} source={source} index={idx} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [documentCount, setDocumentCount] = useState(0)
  const [sessionId] = useState(() => `session_${Date.now()}`)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!input.trim() || loading) return

    const userMessage: Message = {
      id: `user_${Date.now()}`,
      type: 'user',
      content: input.trim(),
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setLoading(true)
    setError(null)

    try {
      const result = await callAIAgent(
        userMessage.content,
        AGENT_ID,
        { session_id: sessionId }
      )

      if (result.success) {
        const agentMessage: Message = {
          id: `agent_${Date.now()}`,
          type: 'agent',
          content: result.response.result?.answer || 'No response',
          response: result.response as SearchResponse,
          timestamp: new Date()
        }
        setMessages(prev => [...prev, agentMessage])
      } else {
        setError(result.error || 'Search failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const handleCopyAnswer = (answer: string) => {
    navigator.clipboard.writeText(answer).catch(() => {
      const textarea = document.createElement('textarea')
      textarea.value = answer
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    })
  }

  return (
    <div className="h-screen flex bg-gray-50">
      {/* Left Sidebar */}
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-lg font-bold text-blue-900">Document Library</h2>
          <p className="text-xs text-gray-600 mt-1">
            {documentCount} document{documentCount !== 1 ? 's' : ''} uploaded
          </p>
        </div>

        <ScrollArea className="flex-1 p-4">
          <KnowledgeBaseUpload
            ragId={RAG_ID}
            onUploadSuccess={(doc) => {
              if (doc.documentCount !== undefined) {
                setDocumentCount(prev => prev + 1)
              }
            }}
            onDeleteSuccess={() => {
              setDocumentCount(prev => Math.max(0, prev - 1))
            }}
          />
        </ScrollArea>

        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <p className="text-xs text-gray-600">
            Supported formats: PDF, DOCX, TXT
          </p>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="bg-blue-900 text-white px-6 py-4 shadow-md">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Knowledge Search Agent</h1>
              <p className="text-sm text-blue-200 mt-1">
                Ask questions about your documents and get accurate answers with citations
              </p>
            </div>
            {messages.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMessages([])}
                className="bg-blue-800 border-blue-700 text-white hover:bg-blue-700"
              >
                Clear Chat
              </Button>
            )}
          </div>
        </div>

        {/* Chat Area */}
        <ScrollArea ref={scrollRef} className="flex-1 p-6">
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <div className="text-center max-w-md">
                <div className="w-16 h-16 mx-auto mb-4 bg-blue-100 rounded-full flex items-center justify-center">
                  <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  Start searching your documents
                </h3>
                <p className="text-sm text-gray-600">
                  Upload documents to the library and ask questions to get accurate answers with source citations
                </p>
              </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto">
              {messages.map(message => (
                <MessageBubble key={message.id} message={message} />
              ))}

              {loading && (
                <div className="flex justify-start mb-4">
                  <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" />
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }} />
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                      <span className="text-xs text-gray-600 ml-2">Searching documents...</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </ScrollArea>

        {/* Error Message */}
        {error && (
          <div className="mx-6 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {/* Search Input */}
        <div className="border-t border-gray-200 bg-white p-4">
          <form onSubmit={handleSearch} className="max-w-4xl mx-auto">
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <Input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask anything about your documents..."
                  disabled={loading}
                  className="pr-10 h-12 text-base"
                />
                <svg
                  className="absolute right-3 top-3.5 h-5 w-5 text-gray-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <Button
                type="submit"
                disabled={loading || !input.trim()}
                size="lg"
                className="bg-blue-600 hover:bg-blue-700 px-6"
              >
                {loading ? 'Searching...' : 'Search'}
              </Button>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              Press Enter to search or click the Search button
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
