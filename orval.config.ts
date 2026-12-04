import { defineConfig } from 'orval'

// El cliente se genera desde openapi.json, que se exporta del API con:
//   curl -s http://localhost:8080/v3/api-docs | python -m json.tool > openapi.json
export default defineConfig({
  api: {
    input: { target: './openapi.json' },
    output: {
      mode: 'tags-split',
      target: './src/api/generated',
      schemas: './src/api/generated/model',
      client: 'react-query',
      httpClient: 'fetch',
      clean: true,
      override: {
        mutator: { path: './src/api/http.ts', name: 'apiFetch' },
        query: { signal: true },
        fetch: { includeHttpResponseReturnType: false },
      },
    },
  },
})
