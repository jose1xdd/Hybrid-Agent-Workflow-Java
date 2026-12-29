# Configura variables de entorno de Ollama optimizadas para AMD RX 9060 XT (16 GB VRAM) en Windows
[Environment]::SetEnvironmentVariable("OLLAMA_VULKAN", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_FLASH_ATTENTION", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KV_CACHE_TYPE", "q8_0", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_NUM_PARALLEL", "2", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KEEP_ALIVE", "30m", "User")

Write-Host "Variables de entorno de Ollama configuradas para RX 9060 XT (16 GB VRAM)."
Write-Host "Reinicia Ollama y ejecuta: ollama pull gemma4:12b"
