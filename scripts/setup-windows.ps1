# Configura variables de entorno de Ollama optimizadas para AMD RX 9060 XT (16 GB VRAM / RDNA 4) en Windows
# Usa ROCm nativo de Ollama 0.40+ (superó a Vulkan en benchmark real: 1189.9 prompt tok/s, 64.3 gen tok/s a 32K)
[Environment]::SetEnvironmentVariable("OLLAMA_VULKAN", $null, "User")
[Environment]::SetEnvironmentVariable("OLLAMA_CONTEXT_LENGTH", "32768", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_FLASH_ATTENTION", "1", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KV_CACHE_TYPE", "q8_0", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_NUM_PARALLEL", "2", "User")
[Environment]::SetEnvironmentVariable("OLLAMA_KEEP_ALIVE", "30m", "User")

Write-Host "Variables de entorno de Ollama configuradas (ROCm nativo, 32K contexto, Flash Attention, KV Q8_0, 2 slots paralelos)."
Write-Host "Reinicia Ollama y ejecuta: ollama pull gemma4:12b"
