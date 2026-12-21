/*
  СПИСОК ТРЕКОВ.

  Сейчас у треков нет аудиофайлов — игра сама генерирует простой бит
  под указанный BPM ("ДЕМО"), чтобы всё работало уже сейчас.

  Когда пришлёшь музыку:
    1. Положи файл в папку www/songs/ (например, cupsize.mp3)
    2. Укажи его в поле file: 'songs/cupsize.mp3'
    3. Поставь точный BPM трека (bpm) и время первого удара (offset, в секундах),
       чтобы ноты попадали в ритм.

  hue — оттенок фона для трека (0–360).
*/
const SONGS = [
  { id: 'cupsize',  title: 'CUPSIZE',            artist: 'everlov3d',      bpm: 128, offset: 0, file: null, duration: 90, hue: 300 },
  { id: 'dare',     title: 'DARE',               artist: 'Gorillaz',       bpm: 120, offset: 0, file: null, duration: 90, hue: 190 },
  { id: 'kiss',     title: 'целоваться',         artist: 'lightprey',      bpm: 140, offset: 0, file: null, duration: 90, hue: 330 },
  { id: 'budu1',    title: 'Буду т… (1)',        artist: 'MORGENSHTERN',   bpm: 130, offset: 0, file: null, duration: 90, hue: 20  },
  { id: 'budu2',    title: 'Буду т… (2)',        artist: 'MORGENSHTERN',   bpm: 130, offset: 0, file: null, duration: 90, hue: 35  },
  { id: 'lastlove', title: 'Последняя Любовь',   artist: 'MORGENSHTERN',   bpm: 124, offset: 0, file: null, duration: 90, hue: 0   },
  { id: 'seychas',  title: 'СЕЙЧАС',             artist: 'NEWLIGHTCHILD',  bpm: 110, offset: 0, file: null, duration: 90, hue: 260 },
  { id: 'dynasty',  title: 'ДИНАСТИЯ',           artist: 'VILLIAN, madk1d', bpm: 140, offset: 0, file: null, duration: 90, hue: 210 },
  { id: 'loser',    title: 'Loser',              artist: 'VIZIOFF',        bpm: 118, offset: 0, file: null, duration: 90, hue: 150 },
  { id: 'hupoy',    title: 'так похуй',          artist: 'фанат кот10',    bpm: 150, offset: 0, file: null, duration: 90, hue: 45  },
];
