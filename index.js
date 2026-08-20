const { Telegraf, Markup, Sessions } = require('telegraf');
const express = require('express');
const fs = require('fs');

// Render o'chib qolmasligi uchun Express server
const app = express();
const PORT = process.env.PORT || 3000;
app.get('/', (req, res) => res.send('Kino Bot Server Ishlamoqda!'));
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

const BOT_TOKEN = process.env.BOT_TOKEN || 'YOUR_TELEGRAM_BOT_TOKEN';
const ADMIN_ID = process.env.ADMIN_ID || '123456789'; // O'zingizning Telegram ID-ingiz
const CHANNEL_URL = 'https://t.me/UzmovieTV'; // Kanal havolasi

const bot = new Telegraf(BOT_TOKEN);

// Vaqtinchalik xotira va ma'lumotlar
let movies = JSON.parse(fs.readFileSync('./movies.json', 'utf8'));
let savedMovies = {}; // { userId: [movieId, ...] }
let vipUsers = new Set();
let adminStates = {}; // Admin kino qo'shish holati

// Ma'lumotlarni saqlash funksiyasi
function saveMoviesData() {
  fs.writeFileSync('./movies.json', JSON.stringify(movies, null, 2));
}

// ---------------- 1. BOSH MENU & HELP ----------------
bot.start((ctx) => {
  ctx.reply(
    `• Assalomu alaykum, ${ctx.from.first_name}!\nBotimizga xush kelibsiz!\n\n🤖 Botdan Oson Foydalanish Uchun Yordam Tugmasini Ustiga Bosing`,
    Markup.keyboard([
      ['• kino qidirish', '• top kino'],
      ['• saqlangan', '• vip'],
      ['• support']
    ]).resize()
  );
});

bot.hears('• support', (ctx) => ctx.reply('👨‍💻 Qo\'llab-quvvatlash xizmati: @x7fan'));

// ---------------- 2. KINO QIDIRISH BO'LIMI ----------------
bot.hears('• kino qidirish', (ctx) => {
  ctx.reply(
    '⚪️ Filmlarni qidirish uchun quyidagilardan birini tanlang:',
    Markup.inlineKeyboard([
      [Markup.button.callback('🎬 Barcha kino', 'all_movies'), Markup.button.switchToCurrentChat('🔍 Nom orqali', '')],
      [Markup.button.callback('📂 Filter', 'open_filter'), Markup.button.callback('✍️ Kino zakaz', 'req_movie')],
      [Markup.button.callback('🎲 Random kino', 'random_movie'), Markup.button.callback('🔝 Bosh menu', 'main_menu')]
    ])
  );
});

// Barcha kino -> Kanalga o'tkazadi
bot.action('all_movies', (ctx) => {
  ctx.reply(`🎬 Barcha kinolar rasmiy kanalimizda joylangan:\n${CHANNEL_URL}`);
});

// Random kino
bot.action('random_movie', (ctx) => {
  const random = movies[Math.floor(Math.random() * movies.length)];
  sendMovieCard(ctx, random);
});

// Kino Zakaz (VIP talab qiladi)
bot.action('req_movie', (ctx) => {
  if (!vipUsers.has(ctx.from.id.toString())) {
    return ctx.reply('⚠️ Kino buyurtma qilish uchun sizda VIP obuna bo\'lishi kerak!');
  }
  ctx.reply('✍️ Buyurtma qilmoqchi bo\'lgan kino nomini yozib yuboring (Adminlar tez orada ko'rib chiqishadi):");
});

// ---------------- 3. INLINE SEARCH (NOM & TOP KINO) ----------------
bot.hears('• top kino', (ctx) => {
  ctx.reply('🎬 Top kinolarni ko\'rish uchun tugmani bosing:', {
    reply_markup: {
      inline_keyboard: [[Markup.button.switchToCurrentChat('🔥 Top Kinolar', 'top')]]
    }
  });
});

bot.on('inline_query', async (ctx) => {
  const query = ctx.inlineQuery.query.toLowerCase().trim();
  let resultsList = movies;

  if (query.startsWith('genre:')) {
    const genreFilter = query.replace('genre:', '').trim();
    resultsList = movies.filter(m => m.genre.toLowerCase() === genreFilter.toLowerCase());
  } else if (query.startsWith('lang:')) {
    const langFilter = query.replace('lang:', '').trim();
    resultsList = movies.filter(m => m.language.toLowerCase() === langFilter.toLowerCase());
  } else if (query.startsWith('year:')) {
    const yearFilter = query.replace('year:', '').trim();
    resultsList = movies.filter(m => m.year === yearFilter);
  } else if (query && query !== 'top') {
    resultsList = movies.filter(m => m.title.toLowerCase().includes(query));
  }

  const results = resultsList.map((movie) => ({
    type: 'article',
    id: movie.id,
    title: movie.title,
    description: `📅 ${movie.year} • ⭐ ${movie.rating} • 👁 ${movie.downloads}`,
    thumb_url: movie.photo_url,
    input_message_content: {
      message_text: getMovieText(movie),
      parse_mode: 'Markdown'
    },
    reply_markup: {
      inline_keyboard: [
        [Markup.button.callback('▶️ Ko\'rish', `watch_${movie.id}`), Markup.button.callback('💾 Saqlash', `save_${movie.id}`)],
        [Markup.button.callback('🔝 Menu', 'main_menu')]
      ]
    }
  }));

  return ctx.answerInlineQuery(results);
});

// ---------------- 4. FILTERLASH ----------------
bot.action('open_filter', (ctx) => {
  ctx.editMessageText(
    '📂 Filterlash uchun kerakli bo\'limni tanlang:',
    Markup.inlineKeyboard([
      [Markup.button.callback('🎭 Janr', 'filter_genre'), Markup.button.callback('🗣 Til', 'filter_lang')],
      [Markup.button.callback('📅 Yil', 'filter_year')]
    ])
  );
});

// Janrlar
bot.action('filter_genre', (ctx) => {
  const genres = ['Drama', 'Fantastik', 'Komediya', 'Ekshn', 'Triller', 'Romantik', 'Qorqinchli', 'Sarguzasht', 'Detektiv', 'Tarixiy', 'Jangari', 'Animatsiya', 'Musiqiy', 'Kriminal', 'Oilaviy', 'Sport'];
  const buttons = genres.map(g => [Markup.button.switchToCurrentChat(g, `genre:${g}`)]);
  ctx.editMessageText('Janrni tanlang:', Markup.inlineKeyboard(buttons));
});

// Tillar
bot.action('filter_lang', (ctx) => {
  const langs = ['Ozbek', 'English', 'Rus', 'Koreya', 'Hind', 'Turk'];
  const buttons = langs.map(l => [Markup.button.switchToCurrentChat(l, `lang:${l}`)]);
  ctx.editMessageText('Tilni tanlang:', Markup.inlineKeyboard(buttons));
});

// Yillar
bot.action('filter_year', (ctx) => {
  const years = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'];
  const buttons = years.map(y => [Markup.button.switchToCurrentChat(y, `year:${y}`)]);
  ctx.editMessageText('Yilni tanlang:', Markup.inlineKeyboard(buttons));
});

// ---------------- 5. SAQLANGANLAR ----------------
bot.action(/^save_(.+)$/, (ctx) => {
  const movieId = ctx.match[1];
  const userId = ctx.from.id;
  if (!savedMovies[userId]) savedMovies[userId] = [];
  
  if (!savedMovies[userId].includes(movieId)) {
    savedMovies[userId].push(movieId);
    ctx.answerCbQuery('✅ Film saqlanganlarga qo\'shildi!');
  } else {
    ctx.answerCbQuery('⚠️ Bu film allaqachon saqlangan!');
  }
});

bot.hears('• saqlangan', (ctx) => {
  const userId = ctx.from.id;
  const userList = savedMovies[userId] || [];

  if (userList.length === 0) {
    return ctx.reply('📂 Saqlangan filmlar mavjud emas.');
  }

  const savedList = movies.filter(m => userList.includes(m.id));
  let msg = '💾 *Sizning saqlangan filmlaringiz:*\n\n';
  const buttons = savedList.map(m => [Markup.button.callback(`🎬 ${m.title}`, `watch_${m.id}`)]);

  ctx.reply(msg, { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) });
});

// ---------------- 6. KINO KO'RISH VA QISMLAR ----------------
bot.action(/^watch_(.+)$/, (ctx) => {
  const movieId = ctx.match[1];
  const movie = movies.find(m => m.id === movieId);
  if (!movie) return ctx.answerCbQuery('Film topilmadi!');

  movie.downloads += 1;
  saveMoviesData();

  ctx.reply(
    `🎬 *${movie.title}*\n\n📺 Jami qismlar: ${movie.parts.length} ta\n📄 Sahifa: 1 / 1\n\nQismni tanlang:`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('1-qism', `part_${movie.id}_1`)],
        [Markup.button.callback('🔝 Menu', 'main_menu')]
      ])
    }
  );
});

bot.action(/^part_(.+)_(.+)$/, (ctx) => {
  const [_, movieId, partNum] = ctx.match;
  const movie = movies.find(m => m.id === movieId);
  
  if (movie && movie.parts[partNum - 1]) {
    ctx.replyWithVideo(movie.parts[partNum - 1].file_id, {
      caption: `🎬 *${movie.title}*\n📺 ${partNum}-qism / ${movie.parts.length}`,
      parse_mode: 'Markdown'
    });
  } else {
    ctx.reply(`🎬 ${movie.title}\n📺 ${partNum}-qism tayyor bo'lgach yuklanadi.`);
  }
});

// ---------------- 7. VIP & TO'LOV SYSTEM ----------------
bot.hears('• vip', (ctx) => {
  ctx.reply(
    `💎 «VIP» obunasi nima uchun kerak?\n\n⚠️ • Kanallarga obuna bo'lish shart emas\n🚫 • Hech qanday reklamalarsiz\n📂 • Kerakli filmlar sifatli formatda\n✍️ • Film buyurtma qilish imkoniyati\n👨‍💻 • 24/7 qo'llab-quvvatlash xizmati`,
    Markup.inlineKeyboard([
      [Markup.button.callback('💳 Sotib olish', 'buy_vip')],
      [Markup.button.callback('❌ Bekor qilish', 'cancel_vip')]
    ])
  );
});

bot.action('buy_vip', (ctx) => {
  ctx.editMessageText(
    `💎 «VIP» obuna muddatini tanlang:\n\n1 oylik - 10,000 so'm\n3 oylik - 25,000 so'm\n6 oylik - 45,000 so'm\n1 yillik - 80,000 so'm`,
    Markup.inlineKeyboard([
      [Markup.button.callback('1 Oylik (10k)', 'pay_10k')],
      [Markup.button.callback('⬅️ Orqaga', 'cancel_vip')]
    ])
  );
});

bot.action('pay_10k', (ctx) => {
  ctx.editMessageText(
    `VIP 1 oylik obuna uchun to'lov:\n\n💳 To'lov miqdori: 13 000 so'm\n💳 To'lov kartasi: \`5614 6822 0618 4717\`\n\n📷 To'lov chekini (rasm) yuboring!`,
    {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([[Markup.button.callback('❌ Bekor qilish', 'cancel_vip')]])
    }
  );
});

bot.action('cancel_vip', (ctx) => ctx.editMessageText('❌ VIP amal bekor qilindi.'));

// Chek qabul qilish va Admin panelga yuborish
bot.on('photo', (ctx) => {
  if (ctx.from.id.toString() === ADMIN_ID && adminStates[ADMIN_ID]) {
    return handleAdminAddingMovie(ctx);
  }

  const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
  
  ctx.telegram.sendPhoto(ADMIN_ID, fileId, {
    caption: `📥 *Yangi VIP To'lov Cheki!*\n\nFoydalanuvchi: ${ctx.from.first_name} (@${ctx.from.username || 'yoq'})\nID: \`${ctx.from.id}\``,
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([
      [
        Markup.button.callback('✅ Tasdiqlash', `approve_${ctx.from.id}`),
        Markup.button.callback('❌ Rad etish', `reject_${ctx.from.id}`)
      ]
    ])
  });

  ctx.reply('📷 Chek adminga yuborildi. Tasdiqlanishini kuting!');
});

// Admin tasdiqlashi
bot.action(/^approve_(.+)$/, (ctx) => {
  const targetId = ctx.match[1];
  vipUsers.add(targetId);
  ctx.telegram.sendMessage(targetId, '🎉 Tabriklaymiz! VIP obunangiz tasdiqlandi.');
  ctx.editMessageCaption(`${ctx.callbackQuery.message.caption}\n\n✅ *TASDIQLANDI*`, { parse_mode: 'Markdown' });
});

bot.action(/^reject_(.+)$/, (ctx) => {
  const targetId = ctx.match[1];
  ctx.telegram.sendMessage(targetId, '❌ Kechirasiz, to\'lov chekingiz rad etildi.');
  ctx.editMessageCaption(`${ctx.callbackQuery.message.caption}\n\n❌ *RAD ETILDI*`, { parse_mode: 'Markdown' });
});

// ---------------- 8. ADMIN PANEL: KINO YUKLASH ----------------
bot.command('admin', (ctx) => {
  if (ctx.from.id.toString() !== ADMIN_ID) return;
  ctx.reply('👨‍💻 Admin panelga xush kelibsiz:', Markup.inlineKeyboard([
    [Markup.button.callback('➕ Yangi Kino Qo\'shish', 'add_movie_start')]
  ]));
});

bot.action('add_movie_start', (ctx) => {
  adminStates[ADMIN_ID] = { step: 'TITLE' };
  ctx.reply('🎬 Kino nomini kiriting:');
});

bot.on('text', (ctx) => {
  const state = adminStates[ctx.from.id];
  if (!state) return;

  if (state.step === 'TITLE') {
    state.title = ctx.message.text;
    state.step = 'YEAR';
    ctx.reply('📅 Chiqqan yilini kiriting (masalan: 2025):');
  } else if (state.step === 'YEAR') {
    state.year = ctx.message.text;
    state.step = 'GENRE';
    ctx.reply('🎭 Janrini kiriting (masalan: Drama | Jangari):');
  } else if (state.step === 'GENRE') {
    state.genre = ctx.message.text;
    state.step = 'LANG';
    ctx.reply('🗣 Tilini kiriting (masalan: O\'zbek):');
  } else if (state.step === 'LANG') {
    state.language = ctx.message.text;
    state.step = 'CODE';
    ctx.reply('🎞 Kino kodini kiriting (masalan: 452):');
  } else if (state.step === 'CODE') {
    state.id = ctx.message.text;
    state.step = 'DESC';
    ctx.reply('📝 Ma\'lumot (bio) kiriting:');
  } else if (state.step === 'DESC') {
    state.description = ctx.message.text;
    state.step = 'PHOTO';
    ctx.reply('🖼 Endi kino poster (rasm) yuboring:');
  }
});

function handleAdminAddingMovie(ctx) {
  const state = adminStates[ADMIN_ID];
  if (state && state.step === 'PHOTO') {
    const photoId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
    
    const newMovie = {
      id: state.id,
      title: state.title,
      year: state.year,
      genre: state.genre,
      language: state.language,
      quality: '1080P',
      rating: '7.0/10',
      downloads: 0,
      photo_url: 'https://picsum.photos/300/400',
      description: state.description,
      parts: []
    };

    movies.push(newMovie);
    saveMoviesData();
    delete adminStates[ADMIN_ID];

    ctx.reply(`✅ *${newMovie.title}* muvaffaqiyatli bazaga qo'shildi! Kodi: ${newMovie.id}`, { parse_mode: 'Markdown' });
  }
}

// Yordamchi tekst
function getMovieText(m) {
  return `🎬 *${m.title}*\n💿 Sifat: ${m.quality}\n⭐ IMDb: ${m.rating}\n🗣 Til: ${m.language} | 📅 Yil: ${m.year}\n🎭 Janr: ${m.genre}\n🎞 Film kodi: ${m.id}\n⬇️ Yuklangan: ${m.downloads} ta\n\n📝 Ma'lumot: ${m.description}`;
}

function sendMovieCard(ctx, movie) {
  ctx.reply(getMovieText(movie), {
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([
      [Markup.button.callback('▶️ Ko\'rish', `watch_${movie.id}`), Markup.button.callback('💾 Saqlash', `save_${movie.id}`)],
      [Markup.button.callback('🔝 Menu', 'main_menu')]
    ])
  });
}

bot.action('main_menu', (ctx) => ctx.reply('🔝 Bosh menu'));

bot.launch();
console.log('Bot muvaffaqiyatli ishga tushdi!');
