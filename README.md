# Busca reversa por frame

Escolha um frame e encontre pessoas com o corpo parecido, ou a mesma cena. Tudo roda no navegador: suas fotos e vídeos não saem do aparelho.

- **Nos seus arquivos:** carregue fotos e vídeos e procure neles.
- **Na internet, sem conta:** escreva o assunto. A página consulta Openverse, Wikimedia Commons, Dailymotion, Internet Archive e, com chave própria, Pexels (só o texto é enviado) e compara os resultados com o seu frame.

A comparação de corpo mede semelhança. Ela não identifica pessoas.

## Arquivos
- `index.html`: a página
- `motor.js`: geometria da cena
- `corpo/corpo.js`: proporção entre peito, cintura e quadril
- `fontes.js`: acervos abertos
- `corpo/visao.mjs`, `corpo/vision_wasm_internal.*`, `corpo/pose.bin`: MediaPipe, do Google, licença Apache 2.0 (`corpo/LICENCA-MEDIAPIPE.txt`)

## Projeção do peito

A largura sozinha não separa um peito reto de um projetado. `corpo/projecao.js` estima a profundidade da foto e mede quanto o peito avança além da reta entre o colo e a cintura. Só é usada em quem já passou pela largura, e só recusa os opostos (reto contra projetado). Em bonecos de teste, com o corpo virado até 25°, separou reto de projetado em todos os casos; não separa médio de grande. Não foi conferida em fotos diferentes da mesma pessoa.

Modelos: Depth Anything V2 Small (Apache 2.0, versão de 8 bits, em `prof1.bin` e `prof2.bin`) e ONNX Runtime Web (MIT). São 47 MB, baixados uma vez.
