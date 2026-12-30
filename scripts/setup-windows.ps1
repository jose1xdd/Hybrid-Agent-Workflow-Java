# Configura variables de entorno de Ollama optimizadas para AMD RX 9060 XT (16 GB VRAM / RDNA 4) en Windows
# Usa ROCm v7.1 nativo de Ollama 0.40+ con gpt-oss:20b (16/16 inteligencia, 1577 prompt tok/s, 65.1 gen tok/s, 12 GB VRAM a 32K)
[Environment]::SetEnvironmentVariable("OLLAMA_VULKAN", $null, "User")
[Environment]::SetEnvironmentVariable("OLLAMA_CONTEXT_LENGTH", "32768", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_FLASH_ATTENTION", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KV_CACHE_TYPE", "q8_0", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_NUM_PARALLEL", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KEEP_ALIVE", "30m", "User")

Write-Host "Variables de entorno de Ollama configuradas (ROCm v7.1 nativo, 32K contexto, Flash Attention, KV Q8_0, parallel=1)."
Write-Host "Reinicia Ollama y ejecuta: ollama pull gpt-oss:20b"
