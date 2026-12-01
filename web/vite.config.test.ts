import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import viteConfig from './vite.config'

describe('Zotero Vite proxy', () => {
  it('removes browser Origin and User-Agent headers before forwarding to Zotero Desktop', () => {
    const proxyConfig = viteConfig.server?.proxy
    const zoteroProxy = proxyConfig && typeof proxyConfig === 'object' ? proxyConfig['/zotero-local'] : undefined
    expect(zoteroProxy?.configure).toBeTypeOf('function')

    const proxyServer = new EventEmitter()
    zoteroProxy?.configure?.(proxyServer as never)
    const proxyRequest = { removeHeader: vi.fn() }
    proxyServer.emit('proxyReq', proxyRequest, {})

    expect(proxyRequest.removeHeader).toHaveBeenCalledWith('origin')
    expect(proxyRequest.removeHeader).toHaveBeenCalledWith('user-agent')
  })
})
