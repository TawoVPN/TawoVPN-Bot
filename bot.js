```javascript
const { Telegraf, Markup } = require("telegraf");
const { createClient } = require("@supabase/supabase-js");
const express = require("express");

const BOT_TOKEN = process.env.BOT_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const ADMIN_ID = 8975624629;
const SUPPORT = "@twhanr";
const CARD = "6219861959654764";
const CARD_OWNER = "طاها نوذری جویباری";
const PORT = process.env.PORT || 3000;

if (!BOT_TOKEN || !SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("BOT_TOKEN, SUPABASE_URL و SUPABASE_KEY باید تنظیم شوند.");
}

const bot = new Telegraf(BOT_TOKEN);
const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = express();

const packages = [
  { gb: 10, price: 70000 },
  { gb: 20, price: 140000 },
  { gb: 30, price: 200000 },
  { gb: 50, price: 300000 },
  { gb: 75, price: 600000 },
  { gb: 100, price: 700000 }
];

const mainKeyboard = Markup.keyboard([
  ["خرید اشتراک🛍️", "تمدید سرویس🗂️"],
  ["سرویس های من🌀", "کیف پول👝"],
  ["پشتیبانی☎️", "حساب من👤"],
  ["اموزش اتصال📲"]
]).resize();

function isAdmin(ctx) {
  return Number(ctx.from?.id) === ADMIN_ID;
}

function money(value) {
  return Number(value || 0).toLocaleString("fa-IR");
}

function safe(value) {
  return String(value ?? "").replace(/[<>&]/g, "");
}

async function setState(id, state) {
  const { error } = await db.from("bot_sessions").upsert({
    telegram_id: id,
    state,
    updated_at: new Date().toISOString()
  });
  if (error) console.error("Session error:", error.message);
}

async function getState(id) {
  const { data, error } = await db
    .from("bot_sessions")
    .select("state")
    .eq("telegram_id", id)
    .maybeSingle();

  if (error) {
    console.error(error.message);
    return {};
  }

  return data?.state || {};
}

async function clearState(id) {
  await setState(id, {});
}

async function ensureUser(ctx) {
  const u = ctx.from;

  const { error } = await db.from("users").upsert({
    telegram_id: u.id,
    username: u.username || null,
    first_name: u.first_name || "کاربر"
  }, { onConflict: "telegram_id" });

  if (error) console.error("User error:", error.message);
}

async function sendAdmin(text, keyboard) {
  try {
    await bot.telegram.sendMessage(
      ADMIN_ID,
      text,
      keyboard ? keyboard : { parse_mode: "HTML" }
    );
  } catch (e) {
    console.error("Admin message error:", e.message);
  }
}

async function getBalance(id) {
  const { data } = await db
    .from("users")
    .select("balance")
    .eq("telegram_id", id)
    .maybeSingle();

  return Number(data?.balance || 0);
}

async function createOrder(values) {
  const { data, error } = await db
    .from("orders")
    .insert(values)
    .select()
    .single();

  if (error) {
    console.error("Order error:", error.message);
    return null;
  }

  return data;
}

async function paymentButtons(orderId) {
  return Markup.inlineKeyboard([
    [Markup.button.callback("💳 کارت به کارت", `card:${orderId}`)],
    [Markup.button.callback("👝 پرداخت با کیف پول", `wallet:${orderId}`)]
  ]);
}

async function showPayment(ctx, order) {
  await ctx.reply(
    `🧾 وی پی ان ${money(order.package_gb)} گیگ\n` +
    `${money(order.package_gb)} گیگ • نامحدود • تک کاربر\n` +
    `💰 مبلغ: ${money(order.price)} تومان\n` +
    `🔹 اسم سرویس: ${safe(order.service_name)}\n\n` +
    `چطور پرداخت می‌کنی؟`,
    await paymentButtons(order.id)
  );
}

async function cardInstructions(ctx, order) {
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  await db.from("orders")
    .update({
      payment_method: order.payment_method,
      expires_at: expires
    })
    .eq("id", order.id);

  await ctx.reply(
    `💳 کارت به کارت\n\n` +
    `مبلغ: ${money(order.price)} تومان\n` +
    `💡 در برنامه‌ی بانک به ریال بزن: ${money(order.price * 10)} ریال\n\n` +
    `شماره‌ی کارت:\n${CARD}\n` +
    `به نام: ${CARD_OWNER}\n\n` +
    `⌛ این شماره ۱۰ دقیقه دیده می‌شود.\n\n` +
    `بعد از واریز، عکس رسید را همین‌جا بفرست.\n` +
    `🧾 شماره‌ی سفارش: ${order.id}`
  );

  await setState(ctx.from.id, {
    type: "receipt",
    orderId: order.id
  });
}

async function showHome(ctx) {
  await clearState(ctx.from.id);
  await ctx.reply(
    "خیلی خوش اومدید به ربات Tawo امیدوارم از خریدتون لذت کافی رو ببرید💎",
    mainKeyboard
  );
}

async function showPackages(ctx) {
  await ctx.reply(
    "لطفا نوع کانفیگ خود را انتخاب کنید",
    Markup.inlineKeyboard([
      ...packages.map(p => [
        Markup.button.callback(
          `وی پی ان ${p.gb} گیگ — ${money(p.price)} تومان`,
          `package:${p.gb}`
        )
      ]),
      [Markup.button.callback("حجم دلخواه🎁", "custom")]
    ])
  );
}

async function askName(ctx, gb, price, custom = false) {
  await setState(ctx.from.id, {
    type: "service_name",
    gb,
    price,
    custom
  });

  await ctx.reply(
    "✏️ اسم سرویست رو بنویس\n" +
    "مثلاً «گوشی علی» یا «لپ‌تاپ». همین اسم توی «📦 سرویس‌های من» و برنامه‌ات دیده می‌شه (۲ تا ۲۴ حرف).\n\n" +
    "اگه نمی‌خوای، «بدون اسم» رو بزن تا خودکار یه اسم بذاریم.",
    Markup.keyboard([["بدون اسم"]]).resize()
  );
}

async function startCustom(ctx) {
  await setState(ctx.from.id, { type: "custom_gb" });
  await ctx.reply(
    "لطفاً حجم دلخواه خود را به گیگابایت وارد کنید. مثال: ۴۰"
  );
}

async function walletMenu(ctx) {
  const balance = await getBalance(ctx.from.id);

  await ctx.reply(
    `👝 کیف پول شما\n\nموجودی: ${money(balance)} تومان`,
    Markup.inlineKeyboard([
      [Markup.button.callback("➕ افزایش موجودی با مبلغ دلخواه", "topup")]
    ])
  );
}

async function myServices(ctx) {
  const { data, error } = await db
    .from("services")
    .select("*")
    .eq("telegram_id", ctx.from.id)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (error) {
    return ctx.reply("خطا در دریافت سرویس‌ها. لطفاً بعداً تلاش کنید.");
  }

  if (!data || !data.length) {
    return ctx.reply("سرویسی ندارید🌀");
  }

  for (const s of data) {
    await ctx.reply(
      `📦 سرویس شما\n\n` +
      `نام: ${safe(s.service_name)}\n` +
      `حجم: ${money(s.volume_gb)} گیگ\n` +
      `وضعیت: ${safe(s.status)}\n` +
      `لینک کانفیگ:\n${s.config_link || "هنوز ثبت نشده است"}`
    );
  }
}

async function account(ctx) {
  const { data: user } = await db
    .from("users")
    .select("*")
    .eq("telegram_id", ctx.from.id)
    .maybeSingle();

  const { count } = await db
    .from("services")
    .select("*", { count: "exact", head: true })
    .eq("telegram_id", ctx.from.id);

  await ctx.reply(
    `👤 حساب کاربری\n\n` +
    `نام: ${safe(user?.first_name || ctx.from.first_name)}\n` +
    `نام کاربری: @${safe(user?.username || "ندارد")}\n` +
    `UID: ${ctx.from.id}\n` +
    `موجودی کیف پول: ${money(user?.balance)} تومان\n` +
    `تعداد سرویس‌ها: ${money(count || 0)}\n` +
    `تاریخ عضویت: ${user?.joined_at ? new Date(user.joined_at).toLocaleDateString("fa-IR") : "ثبت نشده"}`
  );
}

async function renewMenu(ctx) {
  const { data } = await db
    .from("services")
    .select("service_name,volume_gb")
    .eq("telegram_id", ctx.from.id)
    .eq("status", "active");

  if (!data || !data.length) {
    return ctx.reply(
      "سرویسی ندارید🌀",
      Markup.inlineKeyboard([
        [Markup.button.callback("برای خریداری سرویس کلید کنید‼️", "buy")]
      ])
    );
  }

  await setState(ctx.from.id, { type: "renew_name" });
  await ctx.reply(
    "لطفا اسم سرویس خود را وارد کنید🙇\n\n" +
    data.map(s => `• ${safe(s.service_name)} (${money(s.volume_gb)} گیگ)`).join("\n")
  );
}

async function education(ctx) {
  await ctx.reply(
    "📚 آموزش اتصال\n\n" +
    "۱. برنامه را نصب کن:\n" +
    "• اندروید: v2rayNG (گوگل‌پلی یا گیت‌هاب)\n" +
    "• آیفون: Streisand یا V2Box (اپ‌استور)\n" +
    "• ویندوز: v2rayN یا Hiddify\n\n" +
    "۲. لینک اشتراک را کپی کن و در برنامه «Import from clipboard» یا «افزودن از کلیپ‌بورد» را بزن (یا QR را اسکن کن).\n\n" +
    "۳. یک سرور را انتخاب کن و وصل شو."
  );
}

// شروع ربات
bot.start(async ctx => {
  await ensureUser(ctx);
  await showHome(ctx);
});

bot.command("cancel", async ctx => {
  await showHome(ctx);
});

// دکمه‌های اصلی
bot.hears("خرید اشتراک🛍️", showPackages);
bot.hears("تمدید سرویس🗂️", renewMenu);
bot.hears("سرویس های من🌀", myServices);
bot.hears("کیف پول👝", walletMenu);
bot.hears("پشتیبانی☎️", ctx =>
  ctx.reply(
    "برای ارتباط با پشتیبانی ایدی زیر را کلیک کنید",
    Markup.inlineKeyboard([
      [Markup.button.url("ارتباط با پشتیبانی", "https://t.me/twhanr")]
    ])
  )
);
bot.hears("حساب من👤", account);
bot.hears("اموزش اتصال📲", education);

// انتخاب بسته
bot.action(/^package:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const gb = Number(ctx.match[1]);
  const pack = packages.find(p => p.gb === gb);

  if (!pack) return;

  await askName(ctx, gb, pack.price);
});

bot.action("buy", async ctx => {
  await ctx.answerCbQuery();
  await showPackages(ctx);
});

bot.action("custom", async ctx => {
  await ctx.answerCbQuery();
  await startCustom(ctx);
});

// افزایش کیف پول
bot.action("topup", async ctx => {
  await ctx.answerCbQuery();
  await setState(ctx.from.id, { type: "topup_amount" });
  await ctx.reply("لطفا مبلغ دلخواه خود را وارد کنید💤 مثال: ۱۰۰٫۰۰۰🕸️");
});

// انتخاب پرداخت کارت
bot.action(/^card:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("telegram_id", ctx.from.id)
    .eq("status", "pending")
    .maybeSingle();

  if (!order) return ctx.reply("این سفارش معتبر نیست یا قبلاً پرداخت شده است.");

  await db.from("orders").update({
    payment_method: "card"
  }).eq("id", id);

  order.payment_method = "card";
  await cardInstructions(ctx, order);
});

// پرداخت کیف پول
bot.action(/^wallet:(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("telegram_id", ctx.from.id)
    .eq("status", "pending")
    .maybeSingle();

  if (!order) return ctx.reply("این سفارش معتبر نیست یا قبلاً پرداخت شده است.");

  await db.from("orders").update({
    payment_method: "wallet"
  }).eq("id", id);

  const { data: result, error } = await db.rpc("pay_order_with_wallet", {
    p_order_id: id
  });

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در پرداخت. لطفاً دوباره تلاش کنید.");
  }

  if (!result) {
    return ctx.reply("موجودی کیف پول شما کافی نیست یا سفارش قابل پرداخت نیست.");
  }

  await ctx.reply(
    "✅ پرداخت با موفقیت انجام شد.\n\nسفارش شما برای ارسال کانفیگ به مدیر ارسال شد."
  );

  await sendAdmin(
    `💰 سفارش با کیف پول پرداخت شد\n\n` +
    `شماره سفارش: ${id}\n` +
    `کاربر: ${ctx.from.id}\n` +
    `نام سرویس: ${safe(order.service_name)}\n` +
    `حجم: ${order.package_gb} گیگ\n` +
    `مبلغ: ${money(order.price)} تومان`,
    Markup.inlineKeyboard([
      [Markup.button.callback("📤 ارسال کانفیگ", `deliver:${id}`)]
    ])
  );
});

// دریافت پیام‌های متنی و رسید
bot.on("message", async ctx => {
  const id = ctx.from.id;
  const state = await getState(id);

  if (ctx.message.photo && state.type === "receipt") {
    const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", state.orderId)
      .eq("telegram_id", id)
      .eq("status", "pending")
      .maybeSingle();

    if (!order) {
      await clearState(id);
      return ctx.reply("این سفارش معتبر نیست یا قبلاً رسید آن ثبت شده است.");
    }

    if (order.expires_at && new Date(order.expires_at) < new Date()) {
      await clearState(id);
      return ctx.reply("مهلت این سفارش تمام شده است. لطفاً دوباره سفارش ثبت کنید.");
    }

    const { error } = await db.from("orders")
      .update({
        receipt_file_id: fileId,
        status: "awaiting_approval"
      })
      .eq("id", order.id)
      .eq("status", "pending");

    if (error) {
      console.error(error.message);
      return ctx.reply("ثبت رسید انجام نشد. دوباره تلاش کنید.");
    }

    await clearState(id);
    await ctx.reply("🧾 رسید شما دریافت شد و برای بررسی به مدیریت ارسال شد.");

    await sendAdmin(
      `🧾 رسید پرداخت جدید\n\n` +
      `شماره سفارش: ${order.id}\n` +
      `شناسه کاربر: ${id}\n` +
      `مبلغ: ${money(order.price)} تومان\n` +
      `نوع پرداخت: ${order.payment_method}`,
      Markup.inlineKeyboard([
        [Markup.button.callback("✅ تأیید پرداخت", `approve:${order.id}`)],
        [Markup.button.callback("❌ رد رسید", `reject:${order.id}`)]
      ])
    );

    await bot.telegram.sendPhoto(ADMIN_ID, fileId);
    return;
  }

  if (isAdmin(ctx) && state.type === "admin_config") {
    const config = ctx.message.text;

    if (!config || !config.trim()) {
      return ctx.reply("لطفاً لینک کانفیگ را به صورت متن ارسال کنید.");
    }

    const orderId = state.orderId;

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (!order) {
      await clearState(id);
      return ctx.reply("سفارش پیدا نشد.");
    }

    const { error } = await db.from("services").insert({
      telegram_id: order.telegram_id,
      service_name: order.service_name,
      volume_gb: order.package_gb,
      config_link: config.trim(),
      status: "active"
    });

    if (error) {
      console.error(error.message);
      return ctx.reply("ثبت سرویس با خطا مواجه شد.");
    }

    await db.from("orders")
      .update({ status: "completed" })
      .eq("id", orderId);

    await clearState(id);

    await bot.telegram.sendMessage(
      order.telegram_id,
      `🎉 کانفیگ شما آماده شد!\n\n` +
      `نام سرویس: ${safe(order.service_name)}\n` +
      `حجم: ${money(order.package_gb)} گیگ\n\n` +
      `لینک اتصال:\n${config.trim()}`
    );

    return ctx.reply("✅ کانفیگ با موفقیت برای مشتری ارسال شد.");
  }

  if (isAdmin(ctx) && state.type === "admin_custom_price") {
    const price = parseAmount(ctx.message.text);

    if (!price || price <= 0) {
      return ctx.reply("مبلغ معتبر وارد کنید.");
    }

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", state.orderId)
      .maybeSingle();

    if (!order) {
      await clearState(id);
      return ctx.reply("سفارش پیدا نشد.");
    }

    await db.from("orders")
      .update({ price, status: "pending" })
      .eq("id", order.id);

    await clearState(id);

    await bot.telegram.sendMessage(
      order.telegram_id,
      `💎 قیمت حجم دلخواه شما مشخص شد.\n\n` +
      `حجم: ${money(order.package_gb)} گیگ\n` +
      `مبلغ: ${money(price)} تومان\n` +
      `نام سرویس: ${safe(order.service_name)}\n\n` +
      `روش پرداخت را انتخاب کنید:`,
      await paymentButtons(order.id)
    );

    return ctx.reply("قیمت برای مشتری ارسال شد.");
  }

  if (isAdmin(ctx) && state.type === "admin_renew") {
    await clearState(id);

    const orderId = state.orderId;
    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (order) {
      await db.from("orders")
        .update({ status: "completed" })
        .eq("id", orderId);

      await bot.telegram.sendMessage(
        order.telegram_id,
        `✅ درخواست تمدید سرویس شما توسط مدیریت بررسی شد.\nبرای دریافت جزئیات با پشتیبانی ${SUPPORT} ارتباط بگیرید.`
      );
    }

    return ctx.reply("درخواست تمدید بررسی شد.");
  }

  if (typeof ctx.message.text !== "string") return;

  const text = ctx.message.text.trim();

  if (state.type === "service_name") {
    const name = text === "بدون اسم"
      ? `Tawo-${id}-${Date.now().toString().slice(-4)}`
      : text;

    if (name.length < 2 || name.length > 24) {
      return ctx.reply("اسم سرویس باید بین ۲ تا ۲۴ حرف باشد.");
    }

    if (state.custom) {
      const order = await createOrder({
        telegram_id: id,
        package_gb: state.gb,
        price: 0,
        service_name: name,
        payment_method: "custom",
        status: "custom_quote_requested"
      });

      if (!order) return ctx.reply("ثبت درخواست انجام نشد.");

      await clearState(id);
      await ctx.reply("درخواست حجم دلخواه شما برای مدیریت ارسال شد. پس از تعیین قیمت، پیام دریافت می‌کنید.", mainKeyboard);

      await sendAdmin(
        `🎁 درخواست حجم دلخواه\n\n` +
        `شماره سفارش: ${order.id}\n` +
        `کاربر: ${id}\n` +
        `حجم: ${state.gb} گیگ\n` +
        `نام سرویس: ${safe(name)}`,
        Markup.inlineKeyboard([
          [Markup.button.callback("💰 تعیین قیمت", `customprice:${order.id}`)]
        ])
      );

      return;
    }

    const order = await createOrder({
      telegram_id: id,
      package_gb: state.gb,
      price: state.price,
      service_name: name,
      status: "pending"
    });

    if (!order) return ctx.reply("ثبت سفارش انجام نشد.");

    await clearState(id);
    await showPayment(ctx, order);
    return;
  }

  if (state.type === "custom_gb") {
    const gb = parseAmount(text);

    if (!gb || gb < 1 || gb > 10000) {
      return ctx.reply("لطفاً یک حجم معتبر بین ۱ تا ۱۰۰۰۰ گیگ وارد کنید.");
    }

    await setState(id, { type: "service_name", gb, price: 0, custom: true });
    await ctx.reply("حجم ثبت شد. حالا اسم سرویس را وارد کنید.");
    return;
  }

  if (state.type === "topup_amount") {
    const amount = parseAmount(text);

    if (!amount || amount < 1000) {
      return ctx.reply("لطفاً مبلغ معتبر و حداقل ۱۰۰۰ تومان وارد کنید.");
    }

    const order = await createOrder({
      telegram_id: id,
      package_gb: null,
      price: amount,
      service_name: "شارژ کیف پول",
      payment_method: "wallet_topup",
      status: "pending"
    });

    if (!order) return ctx.reply("ثبت درخواست انجام نشد.");

    await cardInstructions(ctx, order);
    return;
  }

  if (state.type === "renew_name") {
    const { data: service } = await db.from("services")
      .select("*")
      .eq("telegram_id", id)
      .eq("service_name", text)
      .eq("status", "active")
      .maybeSingle();

    if (!service) {
      return ctx.reply("سرویسی با این نام پیدا نشد. نام سرویس را دقیق وارد کنید.");
    }

    const order = await createOrder({
      telegram_id: id,
      package_gb: service.volume_gb,
      price: 0,
      service_name: service.service_name,
      payment_method: "renewal_request",
      status: "renewal_requested"
    });

    if (!order) return ctx.reply("ثبت درخواست تمدید انجام نشد.");

    await clearState(id);
    await ctx.reply("درخواست تمدید شما برای مدیریت ارسال شد. به‌زودی بررسی می‌شود.", mainKeyboard);

    await sendAdmin(
      `🗂️ درخواست تمدید سرویس\n\n` +
      `شماره سفارش: ${order.id}\n` +
      `کاربر: ${id}\n` +
      `نام سرویس: ${safe(service.service_name)}\n` +
      `حجم: ${money(service.volume_gb)} گیگ`,
      Markup.inlineKeyboard([
        [Markup.button.callback("✅ ثبت تمدید", `renewdone:${order.id}`)]
      ])
    );

    return;
  }

  // دستورات متنی مدیریت
  if (isAdmin(ctx) && text === "/admin") {
    return ctx.reply("پنل مدیریت فعال است.");
  }
});

// دکمه‌های مدیریت
bot.action(/^approve:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .maybeSingle();

  if (!order) return ctx.reply("این سفارش قبلاً بررسی شده یا وجود ندارد.");

  if (order.payment_method === "wallet_topup") {
    const { data: result, error } = await db.rpc("approve_wallet_topup", {
      p_order_id: id
    });

    if (error) {
      console.error(error.message);
      return ctx.reply("خطا در تأیید شارژ کیف پول.");
    }

    if (!result) return ctx.reply("این رسید قبلاً بررسی شده است.");

    await bot.telegram.sendMessage(
      order.telegram_id,
      `✅ شارژ کیف پول شما تأیید شد.\nمبلغ ${money(order.price)} تومان به کیف پول اضافه شد.`
    );

    return ctx.editMessageText(`✅ شارژ کیف پول سفارش ${id} تأیید شد.`);
  }

  const { error } = await db.from("orders")
    .update({ status: "paid" })
    .eq("id", id)
    .eq("status", "awaiting_approval");

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در تأیید سفارش.");
  }

  await bot.telegram.sendMessage(
    order.telegram_id,
    "✅ پرداخت شما تأیید شد. کانفیگ پس از آماده‌سازی برای شما ارسال می‌شود."
  );

  await ctx.editMessageText(
    `✅ پرداخت سفارش ${id} تأیید شد.\nبرای تحویل کانفیگ روی دکمه زیر بزنید.`,
    Markup.inlineKeyboard([
      [Markup.button.callback("📤 ارسال کانفیگ", `deliver:${id}`)]
    ])
  );
});

bot.action(/^reject:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .maybeSingle();

  if (!order) return ctx.reply("این سفارش قبلاً بررسی شده است.");

  await db.from("orders")
    .update({ status: "rejected" })
    .eq("id", id)
    .eq("status", "awaiting_approval");

  await bot.telegram.sendMessage(
    order.telegram_id,
    `❌ رسید سفارش ${id} تأیید نشد.\nبرای پیگیری با پشتیبانی ${SUPPORT} ارتباط بگیرید.`
  );

  await ctx.editMessageText(`❌ رسید سفارش ${id} رد شد.`);
});

bot.action(/^deliver:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();
  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .in("status", ["paid", "completed"])
    .maybeSingle();

  if (!order) return ctx.reply("سفارش پرداخت‌شده پیدا نشد.");

  await setState(ctx.from.id, {
    type: "admin_config",
    orderId: id
  });

  await ctx.reply(
    `لینک کانفیگ سفارش ${id} را به صورت پیام متنی ارسال کنید.`
  );
});

bot.action(/^customprice:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();
  const id = Number(ctx.match[1]);

  await setState(ctx.from.id, {
    type: "admin_custom_price",
    orderId: id
  });

  await ctx.reply(`قیمت نهایی سفارش ${id} را به تومان وارد کنید.`);
});

bot.action(/^renewdone:(\d+)$/, async ctx => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();
  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "renewal_requested")
    .maybeSingle();

  if (!order) return ctx.reply("درخواست تمدید پیدا نشد یا قبلاً بررسی شده است.");

  await db.from("orders")
    .update({ status: "completed" })
    .eq("id", id);

  await bot.telegram.sendMessage(
    order.telegram_id,
    `✅ درخواست تمدید سرویس ${safe(order.service_name)} ثبت شد.\nبرای دریافت جزئیات با پشتیبانی ${SUPPORT} ارتباط بگیرید.`
  );

  await ctx.editMessageText(`✅ درخواست تمدید ${id} ثبت شد.`);
});

// تبدیل اعداد فارسی و عربی به انگلیسی
function parseAmount(value) {
  const map = {
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9"
  };

  const normalized = String(value).replace(/[۰-۹٠-٩]/g, c => map[c])
    .replace(/[,.،٬٫\s]/g, "");

  if (!/^\d+$/.test(normalized)) return 0;

  const number = Number(normalized);
  return Number.isSafeInteger(number) ? number : 0;
}

// خطاهای ربات
bot.catch((err, ctx) => {
  console.error("Bot error:", err);
  if (ctx) {
    ctx.reply("یک خطای موقت رخ داد. لطفاً دوباره تلاش کنید.").catch(() => {});
  }
});

// راه‌اندازی وب‌سرور و وب‌هوک
app.use(express.json());

app.get("/", (req, res) => {
  res.send("TAWOVPN Bot is running.");
});

if (process.env.RENDER_EXTERNAL_URL) {
  const secret = process.env.WEBHOOK_SECRET;

  if (!secret) {
    throw new Error("WEBHOOK_SECRET باید در تنظیمات Render ثبت شود.");
  }

  const webhookPath = `/telegram/${secret}`;

  app.post(webhookPath, (req, res) => {
    bot.handleUpdate(req.body, res);
  });

  app.listen(PORT, async () => {
    try {
      await bot.telegram.setWebhook(
        `${process.env.RENDER_EXTERNAL_URL}${webhookPath}`
      );
      console.log("TAWOVPN webhook started.");
    } catch (error) {
      console.error("Webhook error:", error);
    }
  });
} else {
  app.listen(PORT, () => {
    console.log("TAWOVPN server started.");
  });

  bot.launch().then(() => {
    console.log("TAWOVPN polling started.");
  }).catch(console.error);
}

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
```
