// Só carrega os módulos da extensão dentro da página do YouTube.
import(chrome.runtime.getURL('lib/game.js'))
  .then(({ start }) => start())
  .catch((error) => console.error('Tecla Certa', error));
