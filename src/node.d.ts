// The few Node built-ins the worker uses; it runs in Node, but the plugin has no @types/node.
declare module 'node:crypto' {
  export function createHash(name: 'sha256'): { update(text: string): { digest(format: 'hex'): string } }
  export function randomUUID(): string
}
declare module 'node:http' {
  export type IncomingMessage = {
    method?: string
    url?: string
    headers: Record<string, string | string[] | undefined>
    setEncoding(encoding: 'utf8'): void
    on(event: 'data', listener: (chunk: string) => void): IncomingMessage
    on(event: 'end', listener: () => void): IncomingMessage
    on(event: 'error', listener: (error: Error) => void): IncomingMessage
  }
  export type ServerResponse = {
    writeHead(status: number, headers?: Record<string, string>): ServerResponse
    end(body?: string): void
  }
  export type Server = {
    listen(port: number, host: string, callback?: () => void): Server
    close(callback?: (error?: Error) => void): Server
    address(): { port: number } | string | null
    once(event: 'error', listener: (error: Error & { code?: string }) => void): Server
    off(event: 'error', listener: (error: Error & { code?: string }) => void): Server
  }
  export function createServer(handler: (request: IncomingMessage, response: ServerResponse) => void): Server
}

declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number; maxBuffer?: number; cwd?: string },
    callback: (error: Error | null, stdout: string, stderr: string) => void
  ): unknown
}

declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function writeFile(path: string, data: string, options?: { flag?: string }): Promise<void>
  export function mkdir(path: string, options: { recursive: true }): Promise<string | undefined>
  export function realpath(path: string): Promise<string>
  export function readdir(path: string): Promise<string[]>
  export function stat(path: string): Promise<{ isDirectory(): boolean; size: number }>
  export function mkdtemp(prefix: string): Promise<string>
  export function rm(path: string, options: { recursive: true; force: true }): Promise<void>
  export function unlink(path: string): Promise<void>
}

declare module 'node:os' {
  export function tmpdir(): string
}

declare module 'node:zlib' {
  export function gunzipSync(data: Uint8Array): { toString(): string }
}
