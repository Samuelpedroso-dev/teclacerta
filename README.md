# Tecla Certa

Uma extensão para Chrome e Edge que transforma tutoriais de piano do YouTube em jogo. O vídeo ocupa a tela, você toca no seu teclado de verdade e o placar no topo mostra quantas notas acertou, como 10 / 12.

## Instalar

**[Baixar o TeclaCerta.zip](TeclaCerta.zip?raw=true)**

1. Extraia o zip em um lugar fixo do computador
2. Abra `chrome://extensions` e ligue o Modo do desenvolvedor
3. Clique em Carregar sem compactação e escolha a pasta `TeclaCerta`
4. Abra um tutorial no YouTube, ou recarregue a aba se ela já estava aberta

## Jogar

1. Clique no botão Tecla Certa no canto da página, ou no ícone da extensão
2. Clique em Ligar microfone e toque uma tecla para testar
3. Clique em Jogar em tela cheia

O vídeo fica sem som durante a partida para o microfone não ouvir o próprio tutorial. Com fone de ouvido, o som pode ser ligado.

## O que aparece na tela

1. Notas certas sobre notas pedidas
2. Cada nota em um visor, dourada quando você acerta e vermelha quando erra
3. A avaliação de cada toque, a sequência, os pontos e a última nota ouvida
4. No fim, uma classificação, o recorde do vídeo e a lista de erros, que volta o vídeo até o ponto escolhido

## Como funciona

A extensão lê os quadros do próprio vídeo e observa a cor de cada tecla do teclado desenhado. A calibração usa as teclas pretas, em grupos de duas e três, para descobrir as notas. O som do microfone passa por um detector de várias notas e por uma confirmação das notas que o vídeo está pedindo. Tudo roda no navegador e nenhuma imagem ou áudio é enviado a um servidor.

## Limites

1. Funciona com tutoriais de notas caindo que colorem as teclas do teclado desenhado embaixo
2. O microfone erra mais em acordes grandes, pedal sustentado e ambiente barulhento
3. A nota vale em qualquer oitava
4. Não funciona em celular

## Desenvolvimento

O código da extensão fica na pasta `extension`. `npm test` roda os testes da leitura do teclado, do detector de notas e da pontuação. A pasta `public` guarda a primeira versão, em formato de site.

## Autor

Samuel Pedroso
