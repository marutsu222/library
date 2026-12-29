(() => {
  "use strict";

  /*
    books.json を読み込み、作品ごとに1枚の表紙へまとめて並べます。

    books.json の項目
    ・series      … シリーズ名。同じ名前のものが1つの作品にまとまります（まとめ方はこれだけで決まります）
    ・seriesCover … ホームと詳細ページの上に出す、シリーズの表紙
    ・layout      … 詳細ページの並べ方。"list" は縦1列、"grid" は大きなアイコンの2列（書かなければ縦1列）
    ・title       … 詳細ページの一覧に、書いたとおりに出ます
    ・publishedAt … 公開日のメモ。画面にも並び順にも使いません
    ホームの作品も、詳細ページの中も、books.json に書いた順に並びます。
    （ホームでは、各シリーズの最初の1件が出てくる順）
    series を書かない本は、一覧をはさまずそのまま開きます。

    ゲームは games.json から読み込み、「ゲームコーナー」1枚にまとめて最後に置きます。
      → ゲームを増やすときは、games.json に1件足すだけです。
      → "star": true と書いたゲームには、金色の枠と左上の★が付きます（書かなければ付きません）。
  */

  const HASH_PREFIX = "#work=";
  const GAMES_HASH = "#games";

  // ゲームのサムネの上に重ねる文字。\n で改行する
  const GAMES_LABEL = "ゲーム\nコーナー";

  // 「ゲームコーナー」と「全〇本」の間に出す説明。/ は、画面が狭いときに改行してよい位置（表示はされない）
  const GAMES_NOTE = "[★]がついたゲームをクリアすると、オリジナルLINEスタンプを無料プレゼント！";

  const elements = {
    grid: document.querySelector("#bookGrid"),
    message: document.querySelector("#catalogMessage"),
    menuToggle: document.querySelector("#menuToggle"),
    menu: document.querySelector("#headerMenu"),
    view: document.querySelector("#episodeView"),
    back: document.querySelector("#episodeBack"),
    workCover: document.querySelector("#episodeWorkCover"),
    workTitle: document.querySelector("#episodeWorkTitle"),
    workNote: document.querySelector("#episodeWorkNote"),
    workCount: document.querySelector("#episodeWorkCount"),
    list: document.querySelector("#episodeList")
  };

  let works = [];
  let games = [];
  let homeScroll = 0;
  let openedFromHome = false;

  function groupIntoWorks(books) {
    const map = new Map();
    books.forEach((book) => {
      // series がない本は、ほかとまとめず1冊だけの作品にする
      const key = book.series ? `series:${book.series}` : `book:${book.id}`;
      if (!map.has(key)) {
        map.set(key, { name: book.series || book.title, isSeries: Boolean(book.series), books: [] });
      }
      map.get(key).books.push(book);
    });

    const result = [...map.values()];
    result.forEach((work) => {
      work.cover = work.books.find((book) => book.seriesCover)?.seriesCover || work.books[0].cover;
      // 数え方の表示だけ、「第〇話」なら「話」、それ以外は「冊」にする
      const unit = work.books.some((book) => /^第.+話/.test(book.title)) ? "話" : "冊";
      work.countLabel = `全${work.books.length}${unit}`;
    });
    return result;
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

  // サムネの文字に使う丸ゴシック。使う文字の分だけを読み込む
  function loadLabelFont() {
    const link = make("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@800&display=swap&text="
      + encodeURIComponent(GAMES_LABEL.replace("\n", ""));
    document.head.append(link);
  }

  function gamesCover() {
    const label = make("span", "work-cover-label", GAMES_LABEL);
    label.style.fontFamily = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Noto Sans JP", sans-serif';
    label.style.fontWeight = "800";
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
    href: work.isSeries ? workHash(work) : readerUrl(work.books[0], work),
    cover: [makeImage(work.cover)],
    title: work.name,
    opensList: work.isSeries
  });

  const createGamesCard = () => createCard({
    href: GAMES_HASH,
    cover: gamesCover(),
    title: "ゲームコーナー",
    opensList: true,
    isGames: true
  });

  // ミニゲームの一覧は、ホームと同じ大きなアイコンで並べる
  function createGameItem(game) {
    const card = createCard({ href: game.url, cover: [makeImage(game.image)], title: game.title });
    card.target = "_blank";
    card.rel = "noopener";
    if (game.star) {
      const frame = card.querySelector(".work-cover");
      frame.classList.add("has-star");
      frame.append(make("span", "work-star", "★"));
    }
    if (game.description) card.append(make("span", "work-description", game.description));
    const item = make("li");
    item.append(card);
    return item;
  }

  function createEpisodeRow(book, work) {
    const link = make("a", "episode-link");
    link.href = readerUrl(book, work);
    link.append(makeImage(book.cover), make("span", "episode-title", book.title), make("span", "episode-read", "読む"));
    const row = make("li");
    row.append(link);
    return row;
  }

  // 大きなアイコンで並べるシリーズ（layout が "grid"）の1冊
  function createBookItem(book, work) {
    const item = make("li");
    item.append(createCard({ href: readerUrl(book, work), cover: [makeImage(book.cover)], title: book.title }));
    return item;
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
        title: "ゲームコーナー",
        note: GAMES_NOTE,
        count: `全${games.length}本`,
        cover: gamesCover(),
        isGames: true,
        isGrid: true,
        rows: games.map(createGameItem)
      };
    }
    const work = workFromHash();
    const isGrid = work?.books.some((book) => book.layout === "grid");
    return work && {
      title: work.name,
      count: work.countLabel,
      cover: [makeImage(work.cover)],
      isGames: false,
      isGrid,
      rows: work.books.map((book) => (isGrid ? createBookItem : createEpisodeRow)(book, work))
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
      elements.workNote.hidden = !list.note;
      elements.workNote.replaceChildren(...(list.note || "").split("/").map((part) => make("span", "", part)));
      elements.workCount.textContent = list.count;
      elements.list.className = list.isGrid ? "work-grid episode-grid" : "episode-list";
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
    loadLabelFont();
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
