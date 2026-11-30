# Tecla Certa

Um jogo que roda em cima de tutoriais de piano do YouTube. O vídeo toca, você toca junto e o placar mostra quantas notas acertou, como 50 de 100.

Site no ar em [teclacerta.vercel.app](https://teclacerta.vercel.app)

![Tela do Tecla Certa com o placar, o leitor do vídeo e o piano](docs/tela.png)

A imagem vem do teste automatizado, que usa um vídeo simulado.

## O que ele faz

1. Lê o teclado desenhado no tutorial e descobre sozinho quais teclas acendem
2. Ouve o que você toca por piano MIDI, microfone ou teclado do computador
3. Conta acertos, erros, notas sobrando, sequência, multiplicador, estrelas e recorde por vídeo
4. Muda a velocidade do vídeo e repete um trecho
5. Lista cada erro com a nota e o momento, e um clique volta o vídeo até lá

## Como usar

1. Abra o site no Chrome ou Edge do computador
2. Cole o link de um tutorial no estilo notas caindo, com o teclado visível embaixo
3. Clique em Ligar leitor e escolha a própria aba na janela do navegador
4. Escolha como vai tocar e dê play

O piano MIDI ligado por cabo USB é a opção mais precisa. Com o microfone, use fone de ouvido ou deixe o vídeo sem som, para o app não ouvir o próprio tutorial.

## Como funciona

A página captura a própria aba, recorta o player e amostra a cor de cada tecla do tutorial cerca de 30 vezes por segundo. A calibração usa o desenho das teclas pretas, em grupos de duas e três, para achar as notas. No microfone, um detector de várias notas procura os harmônicos de cada uma no espectro do som. Tudo roda no navegador e nenhuma imagem ou áudio é enviado a um servidor.

## Limites

1. A leitura funciona com tutoriais que colorem as teclas do teclado desenhado
2. O microfone erra mais em acordes grandes, pedal sustentado e ambiente barulhento
3. A captura da aba não funciona em celular
4. A nota que sai certa mas muito fora do tempo conta como erro

## Rodar no seu computador

Com Python e Node instalados, `npm start` abre o site em `http://localhost:8000` e `npm test` roda os testes da leitura do teclado, do detector de notas e da pontuação.

## Autor

Samuel Pedroso
