(() => {
  "use strict";

  /*
    books.json を読み込み、作品ごとに1枚の表紙へまとめて並べます。

    ・タイトルが「作品名 第4話「〇〇」」の形なら、同じ作品名どうしが自動でまとまります。
      → 新しい話は、今までどおり books.json に1件足すだけです。
    ・タイトルが「作品名 2025年」の形のときも、同じ作品名どうしがまとまります。
      ホームの表紙には、その本のフォルダにある「フォルダ名_cover.webp」を使います。
      （例：books/youth_001/youth_001_cover.webp）
    ・それ以外の作品の表紙には、いちばん最初の話の表紙を使います。
    ・どちらの形でもない本は、"series": "作品名" でまとめ、
      "seriesCover": "画像の場所" で表紙を決めることもできます。

    ミニゲームは games.json から読み込み、「ミニゲーム集」1枚にまとめて最後に置きます。
      → ゲームを増やすときは、games.json に1件足すだけです。
  */

  const HASH_PREFIX = "#work=";
  const GAMES_HASH = "#games";
  const EPISODE_TITLE = /^(.+?)\s*第\s*([0-9０-９]+)\s*話\s*(.*)$/;
  const YEAR_TITLE = /^(.+?)\s*([0-9０-９]{4})\s*年$/;

  const elements = {
    grid: document.querySelector("#bookGrid"),
    message: document.querySelector("#catalogMessage"),
    menuToggle: document.querySelector("#menuToggle"),
    menu: document.querySelector("#headerMenu"),
    view: document.querySelector("#episodeView"),
    back: document.querySelector("#episodeBack"),
    workCover: document.querySelector("#episodeWorkCover"),
    workTitle: document.querySelector("#episodeWorkTitle"),
    workCount: document.querySelector("#episodeWorkCount"),
    list: document.querySelector("#episodeList")
  };

  let works = [];
  let games = [];
  let homeScroll = 0;
  let openedFromHome = false;

  // "2026-11-1" のような書き方でも正しく比べられるよう、数値にする
  const dateValue = (text) => {
    const [year, month, day] = String(text || "").split("-").map(Number);
    return (year || 0) * 10000 + (month || 0) * 100 + (day || 0);
  };

  const dateLabel = (text) => {
    const [year, month, day] = String(text || "").split("-").map(Number);
    return year && month && day ? `${year}年${month}月${day}日` : "";
  };

  // "./books/youth_001/book_2025.json" → "./books/youth_001/youth_001_cover.webp"
  const folderCover = (path) => {
    const match = String(path || "").match(/^(.*\/)?([^/]+)\/[^/]+$/);
    return match ? `${match[1] || ""}${match[2]}/${match[2]}_cover.webp` : "";
  };

  function groupIntoWorks(books) {
    const map = new Map();
    books.forEach((book) => {
      const bookTitle = String(book.title || "");
      const episodeMatch = bookTitle.match(EPISODE_TITLE);
      const yearMatch = episodeMatch ? null : bookTitle.match(YEAR_TITLE);
      const match = episodeMatch || yearMatch;
      const name = book.series || (match ? match[1] : bookTitle);
      const number = match ? Number(match[2].normalize("NFKC")) : null;
      const episode = {
        book,
        number,
        isEpisode: Boolean(episodeMatch),
        label: episodeMatch ? `第${number}話` : yearMatch ? `${number}年` : bookTitle,
        name: episodeMatch ? episodeMatch[3] : "",
        homeCover: book.seriesCover || (yearMatch ? folderCover(book.bookData) : "")
      };
      if (!map.has(name)) map.set(name, { name, episodes: [], isSeries: false });
      const work = map.get(name);
      work.episodes.push(episode);
      if (match || book.series) work.isSeries = true;
    });

    const result = [...map.values()];
    result.forEach((work) => {
      work.episodes.sort((a, b) =>
        (a.number ?? Infinity) - (b.number ?? Infinity) ||
        dateValue(a.book.publishedAt) - dateValue(b.book.publishedAt));
      work.cover = work.episodes.find(({ homeCover }) => homeCover)?.homeCover || work.episodes[0].book.cover;
      // 「第〇話」が付かないものは「冊」で数える
      const unit = work.episodes.some(({ isEpisode }) => isEpisode) ? "話" : "冊";
      work.countLabel = `全${work.episodes.length}${unit}`;
      work.updated = Math.max(...work.episodes.map(({ book }) => dateValue(book.publishedAt)));
    });
    // 最近更新された作品を先に
    return result.sort((a, b) => b.updated - a.updated);
  }

  const workHash = (work) => HASH_PREFIX + encodeURIComponent(work.name);

  const readerUrl = (book, work) => {
    const params = new URLSearchParams({ book: book.bookData, id: book.id });
    if (work.isSeries) params.set("work", work.name);
    return `./viewer.html?${params.toString()}`;
  };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function makeImage(src) {
    const image = make("img");
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = "";
    image.src = src;
    return image;
  }

  function gamesCover() {
    const label = make("span", "work-cover-label", "ミニ\nゲーム集");
    label.setAttribute("aria-hidden", "true"); // すぐ下のタイトルと同じ内容なので読み上げない
    // 先頭から4本までのゲーム画面を並べて表紙にする
    const images = games.slice(0, 4).map((game) => makeImage(game.image));
    const collage = make("span", `games-collage${images.length === 4 ? " is-four" : ""}`);
    collage.append(...images);
    return [collage, label];
  }

  function createCard({ href, cover, title, opensList, isGames }) {
    const card = make("a", "work-card");
    card.href = href;
    const frame = make("span", `work-cover${isGames ? " is-games" : ""}`);
    frame.append(...cover);
    card.append(frame, make("span", "work-title", title));
    if (opensList) {
      card.addEventListener("click", () => {
        homeScroll = window.scrollY;
        openedFromHome = true;
      });
    }
    return card;
  }

  const createWorkCard = (work) => createCard({
    // 1冊だけの本は、一覧をはさまずそのまま開く
    href: work.isSeries ? workHash(work) : readerUrl(work.episodes[0].book, work),
    cover: [makeImage(work.cover)],
    title: work.name,
    opensList: work.isSeries
  });

  const createGamesCard = () => createCard({
    href: GAMES_HASH,
    cover: gamesCover(),
    title: "ミニゲーム集",
    opensList: true,
    isGames: true
  });

  // ミニゲームの一覧は、ホームと同じ大きなアイコンで並べる
  function createGameItem(game) {
    const card = createCard({ href: game.url, cover: [makeImage(game.image)], title: game.title });
    card.target = "_blank";
    card.rel = "noopener";
    if (game.description) card.append(make("span", "work-description", game.description));
    const item = make("li");
    item.append(card);
    return item;
  }

  function createEpisodeRow(episode, work) {
    const link = make("a", "episode-link");
    link.href = readerUrl(episode.book, work);
    const text = make("span");
    text.append(make("span", "episode-number", episode.label));
    if (episode.name) text.append(make("span", "episode-name", episode.name));
    const date = episode.isEpisode ? dateLabel(episode.book.publishedAt) : "";
    if (date) text.append(make("span", "episode-date", date));
    link.append(makeImage(episode.book.cover), text, make("span", "episode-read", "読む"));
    const row = make("li");
    row.append(link);
    return row;
  }

  function workFromHash() {
    if (!window.location.hash.startsWith(HASH_PREFIX)) return null;
    try {
      const name = decodeURIComponent(window.location.hash.slice(HASH_PREFIX.length));
      return works.find((work) => work.name === name) || null;
    } catch {
      return null;
    }
  }

  // 今のURLで開く一覧の中身。ホームを出すときは null
  function currentList() {
    if (window.location.hash === GAMES_HASH && games.length) {
      return {
        title: "ミニゲーム集",
        count: `全${games.length}本`,
        cover: gamesCover(),
        isGames: true,
        rows: games.map(createGameItem)
      };
    }
    const work = workFromHash();
    return work && {
      title: work.name,
      count: work.countLabel,
      cover: [makeImage(work.cover)],
      isGames: false,
      rows: work.episodes.map((episode) => createEpisodeRow(episode, work))
    };
  }

  const jumpTo = (top) => window.scrollTo({ top, behavior: "instant" });

  // URLの # に合わせて、ホームと話の一覧を切り替える（スマホの「戻る」でも動く）
  function showCurrentView() {
    const list = currentList();
    const wasOpen = !elements.view.hidden;
    elements.view.hidden = !list;
    document.body.classList.toggle("showing-episodes", Boolean(list));

    if (list) {
      elements.workCover.replaceChildren(...list.cover);
      elements.workCover.classList.toggle("is-games", list.isGames);
      elements.workTitle.textContent = list.title;
      elements.workCount.textContent = list.count;
      elements.list.className = list.isGames ? "work-grid game-grid" : "episode-list";
      elements.list.replaceChildren(...list.rows);
      jumpTo(0);
      elements.workTitle.focus({ preventScroll: true });
      return;
    }

    if (!wasOpen) return;
    const returning = openedFromHome;
    openedFromHome = false;
    const target = window.location.hash.length > 1 && document.getElementById(window.location.hash.slice(1));
    if (target && target.id !== "top") target.scrollIntoView({ behavior: "instant" });
    else jumpTo(returning && !target ? homeScroll : 0);
  }

  function setupControls() {
    elements.menuToggle?.addEventListener("click", () => {
      const open = elements.menuToggle.getAttribute("aria-expanded") !== "true";
      elements.menuToggle.setAttribute("aria-expanded", String(open));
      elements.menuToggle.setAttribute("aria-label", open ? "メニューを閉じる" : "メニューを開く");
      elements.menu?.classList.toggle("open", open);
    });
    elements.menu?.querySelectorAll("a, button").forEach((link) => link.addEventListener("click", () => {
      elements.menuToggle?.setAttribute("aria-expanded", "false");
      elements.menu?.classList.remove("open");
    }));

    elements.back.addEventListener("click", (event) => {
      if (!openedFromHome) return;
      event.preventDefault();
      window.history.back();
    });
    window.addEventListener("hashchange", showCurrentView);
  }

  async function fetchList(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error(`${path} must contain an array`);
    return data;
  }

  async function init() {
    setupControls();
    // 片方が読み込めなくても、もう片方は表示する
    const [books, gameList] = await Promise.allSettled([
      fetchList("./books.json"),
      fetchList("./games.json")
    ]);
    [books, gameList].forEach((result) => {
      if (result.status === "rejected") console.error(result.reason);
    });
    works = groupIntoWorks(books.value || []);
    games = gameList.value || [];

    const cards = works.map(createWorkCard);
    if (games.length) cards.push(createGamesCard());
    elements.grid.replaceChildren(...cards);

    const failed = books.status === "rejected";
    elements.message.hidden = !failed && cards.length > 0;
    elements.message.textContent = failed ? "漫画を読み込めませんでした。" : "まだ作品がありません。";
    showCurrentView();
  }

  init();
})();
