# Busca reversa por frame

Escolha um frame e encontre a mesma cena, ou outras pessoas na mesma pose e com proporções parecidas. Tudo roda no navegador: suas fotos e vídeos não saem do aparelho.

- **Nos seus arquivos:** carregue fotos e vídeos e procure neles.
- **Na internet, sem conta:** escreva o assunto. A página consulta Openverse, Wikimedia Commons e Dailymotion (só o texto é enviado) e compara os resultados com o seu frame.

A comparação de corpo mede semelhança. Ela não identifica pessoas.

## Arquivos
- `index.html`: a página
- `motor.js`: geometria da cena
- `corpo/corpo.js`: pose e proporções
- `fontes.js`: acervos abertos
- `corpo/visao.mjs`, `corpo/vision_wasm_internal.*`, `corpo/pose.bin`, `corpo/visual.bin`: MediaPipe, do Google, licença Apache 2.0 (`corpo/LICENCA-MEDIAPIPE.txt`)
