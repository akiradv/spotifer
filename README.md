# spotifer

Organize suas músicas: duração total, tipo de lançamento e tracklist, tudo no navegador.

## Como usar

1. Arraste arquivos de áudio para a página (ou clique em **Selecionar arquivos**, ou cole com `Ctrl+V`)
2. O spotifer lê duração, título, artista e capa de cada arquivo (ID3) e monta a tracklist
3. Dê um nome ao álbum, adicione a capa e reordene as faixas arrastando
4. Exporte o JSON ou uma imagem da tracklist

## Recursos

- Álbum salvo no navegador (localStorage + IndexedDB)
- Player integrado com controles de mídia do sistema
- Leitura de tags ID3 (título, artista, álbum e capa)
- Importar pasta inteira, arrastar em qualquer lugar da página
- Renomear faixa, remover faixa com desfazer (`Ctrl+Z`)
- Buscar na tracklist, ordenar por nome ou duração
- Exportar JSON (copiar ou baixar) e imagem PNG da tracklist
- Tema claro/escuro e tema automático
- Fundo ambiente criado a partir da capa
- Atalhos: `Ctrl+S` exporta, `Ctrl+,` configurações, `U` selecionar arquivos

## Rodar localmente

```bash
npx serve .
```

Ou abra o `index.html` direto no navegador. O player funciona melhor servido de um servidor local simples.

## Licença

MIT