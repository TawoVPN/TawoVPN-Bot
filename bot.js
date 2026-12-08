const { Telegraf, Markup } = require("telegraf");
const { createClient } = require("@supabase/supabase-js");
const express = require("express");

const BOT_TOKEN = process.env.BOT_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;
const ADMIN_ID = 8975624629;
const SUPPORT = "twhanr";
const CARD = "6219861959654764";
const CARD_OWNER = "طاها نوذری جویباری";
const PORT = process.env.PORT || 3000;

if (!BOT_TOKEN || !SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error("Missing environment variables");
}

const bot = new Telegraf(BOT_TOKEN);
const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = express();

app.use(express.json());

const packages = [
  { gb: 10, price: 70000 },
  { gb: 20, price: 140000 },
  { gb: 30, price: 200000 },
  { gb: 50, price: 300000 },
  { gb: 75, price: 600000 },
  { gb: 100, price: 700000 }
];

const keyboard = Markup.keyboard([
  ["خرید اشتراک🛍️", "تمدید سرویس🗂️"],
  ["سرویس های من🌀", "کیف پول👝"],
  ["پشتیبانی☎️", "حساب من👤"],
  ["اموزش اتصال📲"]
]).resize();

function admin(ctx) {
  return Number(ctx.from.id) === ADMIN_ID;
}

function money(n) {
  return Number(n || 0).toLocaleString("fa-IR");
}

function clean(s) {
  return String(s || "").replace(/[<>&]/g, "");
}

function parseNumber(value) {
  const digits = {
    "۰": "0", "۱": "1", "۲": "2", "۳": "3",
    "۴": "4", "۵": "5", "۶": "6", "۷": "7",
    "۸": "8", "۹": "9",
    "٠": "0", "١": "1", "٢": "2",
    "٣": "3", "٤": "4", "٥": "5",
    "٦": "6", "٧": "7", "٨": "8", "٩": "9"
  };

  const result = String(value)
    .replace(/[۰-۹٠-٩]/g, c => digits[c])
    .replace(/[,\s،٬٫.]/g, "");

  if (!/^\d+$/.test(result)) return 0;

  const number = Number(result);
  return Number.isSafeInteger(number) ? number : 0;
}

async function stateSet(id, state) {
  const { error } = await db.from("bot_sessions").upsert({
    telegram_id: id,
    state,
    updated_at: new Date().toISOString()
  });

  if (error) console.error("State:", error.message);
}

async function stateGet(id) {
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

async function stateClear(id) {
  await stateSet(id, {});
}

async function saveUser(ctx) {
  const u = ctx.from;

  const { error } = await db.from("users").upsert({
    telegram_id: u.id,
    username: u.username || null,
    first_name: u.first_name || "کاربر"
  }, {
    onConflict: "telegram_id",
    ignoreDuplicates: false
  });

  if (error) console.error("User:", error.message);
}

async function createOrder(values) {
  const { data, error } = await db
    .from("orders")
    .insert(values)
    .select()
    .single();

  if (error) {
    console.error("Order:", error.message);
    return null;
  }

  return data;
}

async function sendAdmin(text, markup) {
  try {
    await bot.telegram.sendMessage(ADMIN_ID, text, markup || {});
  } catch (e) {
    console.error("Admin:", e.message);
  }
}

async function getBalance(id) {
  const { data, error } = await db
    .from("users")
    .select("balance")
    .eq("telegram_id", id)
    .maybeSingle();

  if (error) console.error(error.message);
  return Number(data?.balance || 0);
}

async function home(ctx) {
  await stateClear(ctx.from.id);

  await ctx.reply(
    "خیلی خوش اومدید به ربات Tawo امیدوارم از خریدتون لذت کافی رو ببرید💎",
    keyboard
  );
}

async function showPackages(ctx) {
  const buttons = packages.map(p => [
    Markup.button.callback(
      `وی پی ان ${p.gb} گیگ — ${money(p.price)} تومان`,
      `pkg_${p.gb}`
    )
  ]);

  buttons.push([
    Markup.button.callback("حجم دلخواه🎁", "custom")
  ]);

  await ctx.reply(
    "لطفا نوع کانفیگ خود را انتخاب کنید",
    Markup.inlineKeyboard(buttons)
  );
}

async function askServiceName(ctx, gb, price, custom) {
  await stateSet(ctx.from.id, {
    type: "service_name",
    gb,
    price,
    custom
  });

  await ctx.reply(
    "✏️ اسم سرویست رو بنویس\n" +
    "مثلاً «گوشی علی» یا «لپ‌تاپ». همین اسم توی «سرویس‌های من» و برنامه‌ات دیده می‌شه (۲ تا ۲۴ حرف).\n\n" +
    "اگه نمی‌خوای، «بدون اسم» رو بزن تا خودکار یه اسم بذاریم.",
    Markup.keyboard([["بدون اسم"], ["لغو"]]).resize()
  );
}

function paymentButtons(orderId) {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(
        "💳 کارت به کارت",
        `card_${orderId}`
      )
    ],
    [
      Markup.button.callback(
        "👝 پرداخت با کیف پول",
        `wallet_${orderId}`
      )
    ]
  ]);
}

async function showPayment(ctx, order) {
  await ctx.reply(
    `🧾 وی پی ان ${money(order.package_gb)} گیگ\n` +
    `${money(order.package_gb)} گیگ • نامحدود • تک کاربر\n` +
    `💰 مبلغ: ${money(order.price)} تومان\n` +
    `🔹 اسم سرویس: ${clean(order.service_name)}\n\n` +
    "چطور پرداخت می‌کنی؟",
    paymentButtons(order.id)
  );
}

async function cardInstructions(ctx, order) {
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const { error } = await db.from("orders")
    .update({ expires_at: expires })
    .eq("id", order.id);

  if (error) console.error(error.message);

  await stateSet(ctx.from.id, {
    type: "receipt",
    orderId: order.id
  });

  await ctx.reply(
    "💳 کارت به کارت\n\n" +
    `مبلغ: ${money(order.price)} تومان\n` +
    `💡 در برنامه‌ی بانک به ریال بزن: ${money(order.price * 10)} ریال\n\n` +
    `شماره‌ی کارت:\n${CARD}\n` +
    `به نام: ${CARD_OWNER}\n\n` +
    "⌛ این شماره ۱۰ دقیقه دیده می‌شود.\n\n" +
    "بعد از واریز، عکس رسید را همین‌جا بفرست.\n" +
    `🧾 شماره‌ی سفارش: ${order.id}`
  );
}

async function showWallet(ctx) {
  const balance = await getBalance(ctx.from.id);

  await ctx.reply(
    `👝 کیف پول شما\n\nموجودی: ${money(balance)} تومان`,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          "➕ افزایش موجودی با مبلغ دلخواه",
          "topup"
        )
      ]
    ])
  );
}

async function showServices(ctx) {
  const { data, error } = await db.from("services")
    .select("*")
    .eq("telegram_id", ctx.from.id)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در دریافت سرویس‌ها.");
  }

  if (!data || data.length === 0) {
    return ctx.reply("سرویسی ندارید🌀");
  }

  for (const s of data) {
    await ctx.reply(
      `📦 سرویس شما\n\n` +
      `نام: ${clean(s.service_name)}\n` +
      `حجم: ${money(s.volume_gb)} گیگ\n` +
      `لینک کانفیگ:\n${s.config_link || "هنوز ثبت نشده است"}`
    );
  }
}

async function showAccount(ctx) {
  const { data: user } = await db.from("users")
    .select("*")
    .eq("telegram_id", ctx.from.id)
    .maybeSingle();

  const { count } = await db.from("services")
    .select("*", { count: "exact", head: true })
    .eq("telegram_id", ctx.from.id);

  await ctx.reply(
    `👤 حساب کاربری\n\n` +
    `نام: ${clean(user?.first_name || ctx.from.first_name)}\n` +
    `نام کاربری: ${user?.username ? "@" + clean(user.username) : "ندارد"}\n` +
    `UID: ${ctx.from.id}\n` +
    `موجودی: ${money(user?.balance)} تومان\n` +
    `تعداد سرویس‌ها: ${money(count || 0)}`
  );
}

async function renewMenu(ctx) {
  const { data, error } = await db.from("services")
    .select("*")
    .eq("telegram_id", ctx.from.id)
    .eq("status", "active");

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در دریافت سرویس‌ها.");
  }

  if (!data || data.length === 0) {
    return ctx.reply(
      "سرویسی ندارید🌀",
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            "برای خریداری سرویس کلید کنید‼️",
            "buy"
          )
        ]
      ])
    );
  }

  await stateSet(ctx.from.id, { type: "renew_name" });

  await ctx.reply(
    "لطفا اسم سرویس خود را وارد کنید🙇\n\n" +
    data.map(s => `• ${clean(s.service_name)}`).join("\n")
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

// شروع
bot.start(async ctx => {
  await saveUser(ctx);
  await home(ctx);
});

bot.command("cancel", home);

bot.hears("لغو", home);
bot.hears("خرید اشتراک🛍️", showPackages);
bot.hears("تمدید سرویس🗂️", renewMenu);
bot.hears("سرویس های من🌀", showServices);
bot.hears("کیف پول👝", showWallet);
bot.hears("حساب من👤", showAccount);
bot.hears("اموزش اتصال📲", education);

bot.hears("پشتیبانی☎️", ctx => {
  return ctx.reply(
    "برای ارتباط با پشتیبانی ایدی زیر را کلیک کنید",
    Markup.inlineKeyboard([
      [
        Markup.button.url(
          "ارتباط با پشتیبانی",
          `https://t.me/${SUPPORT}`
        )
      ]
    ])
  );
});

// انتخاب بسته
bot.action(/^pkg_(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const gb = Number(ctx.match[1]);
  const pack = packages.find(p => p.gb === gb);

  if (!pack) return;

  await askServiceName(ctx, gb, pack.price, false);
});

bot.action("buy", async ctx => {
  await ctx.answerCbQuery();
  await showPackages(ctx);
});

// حجم دلخواه
bot.action("custom", async ctx => {
  await ctx.answerCbQuery();

  await stateSet(ctx.from.id, {
    type: "custom_gb"
  });

  await ctx.reply(
    "لطفاً حجم دلخواه خود را به گیگابایت وارد کنید. مثال: ۴۰"
  );
});

// افزایش کیف پول
bot.action("topup", async ctx => {
  await ctx.answerCbQuery();

  await stateSet(ctx.from.id, {
    type: "topup_amount"
  });

  await ctx.reply(
    "لطفا مبلغ دلخواه خود را وارد کنید💤 مثال: ۱۰۰٫۰۰۰🕸️"
  );
});

// کارت به کارت
bot.action(/^card_(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const orderId = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("telegram_id", ctx.from.id)
    .eq("status", "pending")
    .maybeSingle();

  if (!order) {
    return ctx.reply("این سفارش معتبر نیست یا قبلاً بررسی شده است.");
  }

  const { error } = await db.from("orders")
    .update({ payment_method: "card" })
    .eq("id", orderId)
    .eq("status", "pending");

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در انتخاب روش پرداخت.");
  }

  order.payment_method = "card";
  await cardInstructions(ctx, order);
});

// پرداخت کیف پول
bot.action(/^wallet_(\d+)$/, async ctx => {
  await ctx.answerCbQuery();

  const orderId = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("telegram_id", ctx.from.id)
    .eq("status", "pending")
    .maybeSingle();

  if (!order) {
    return ctx.reply("این سفارش معتبر نیست یا قبلاً پرداخت شده است.");
  }

  const { error: updateError } = await db.from("orders")
    .update({ payment_method: "wallet" })
    .eq("id", orderId)
    .eq("status", "pending");

  if (updateError) {
    console.error(updateError.message);
    return ctx.reply("خطا در انتخاب روش پرداخت.");
  }

  const { data: paid, error } = await db.rpc(
    "pay_order_with_wallet",
    { p_order_id: orderId }
  );

  if (error) {
    console.error(error.message);
    return ctx.reply("خطا در پرداخت کیف پول.");
  }

  if (!paid) {
    return ctx.reply(
      "موجودی کیف پول کافی نیست یا سفارش قبلاً پرداخت شده است."
    );
  }

  await ctx.reply(
    "✅ پرداخت با موفقیت انجام شد.\nکانفیگ شما پس از آماده‌سازی ارسال می‌شود."
  );

  await sendAdmin(
    `💰 سفارش پرداخت‌شده با کیف پول\n\n` +
    `شماره سفارش: ${orderId}\n` +
    `شناسه کاربر: ${ctx.from.id}\n` +
    `نام سرویس: ${clean(order.service_name)}\n` +
    `حجم: ${money(order.package_gb)} گیگ\n` +
    `مبلغ: ${money(order.price)} تومان`,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          "📤 ارسال کانفیگ",
          `deliver_${orderId}`
        )
      ]
    ])
  );
});

// دریافت پیام‌ها
bot.on("message", async ctx => {
  const id = ctx.from.id;
  const state = await stateGet(id);

  // رسید پرداخت
  if (ctx.message.photo && state.type === "receipt") {
    const fileId = ctx.message.photo[
      ctx.message.photo.length - 1
    ].file_id;

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", state.orderId)
      .eq("telegram_id", id)
      .eq("status", "pending")
      .maybeSingle();

    if (!order) {
      await stateClear(id);
      return ctx.reply("این سفارش معتبر نیست یا قبلاً بررسی شده است.");
    }

    if (
      order.expires_at &&
      new Date(order.expires_at).getTime() < Date.now()
    ) {
      await stateClear(id);
      return ctx.reply("مهلت سفارش تمام شده است. لطفاً دوباره سفارش بدهید.");
    }

    const { data: updated, error } = await db.from("orders")
      .update({
        receipt_file_id: fileId,
        status: "awaiting_approval"
      })
      .eq("id", order.id)
      .eq("status", "pending")
      .select("id");

    if (error || !updated || updated.length === 0) {
      console.error(error?.message);
      return ctx.reply("ثبت رسید انجام نشد یا قبلاً ثبت شده است.");
    }

    await stateClear(id);

    await ctx.reply(
      "🧾 رسید شما دریافت شد و برای بررسی به مدیریت ارسال شد."
    );

    await sendAdmin(
      `🧾 رسید پرداخت جدید\n\n` +
      `شماره سفارش: ${order.id}\n` +
      `شناسه کاربر: ${id}\n` +
      `مبلغ: ${money(order.price)} تومان\n` +
      `نوع پرداخت: ${clean(order.payment_method)}`,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            "✅ تأیید پرداخت",
            `approve_${order.id}`
          )
        ],
        [
          Markup.button.callback(
            "❌ رد رسید",
            `reject_${order.id}`
          )
        ]
      ])
    );

    await bot.telegram.sendPhoto(ADMIN_ID, fileId);
    return;
  }

  if (typeof ctx.message.text !== "string") return;

  const text = ctx.message.text.trim();

  // ورود نام سرویس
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

      if (!order) {
        return ctx.reply("ثبت درخواست انجام نشد.");
      }

      await stateClear(id);
      await ctx.reply(
        "درخواست حجم دلخواه شما برای مدیریت ارسال شد. بعد از تعیین قیمت پیام دریافت می‌کنید.",
        keyboard
      );

      await sendAdmin(
        `🎁 درخواست حجم دلخواه\n\n` +
        `شماره سفارش: ${order.id}\n` +
        `کاربر: ${id}\n` +
        `حجم: ${money(state.gb)} گیگ\n` +
        `نام سرویس: ${clean(name)}`,
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              "💰 تعیین قیمت",
              `price_${order.id}`
            )
          ]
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

    if (!order) {
      return ctx.reply("ثبت سفارش انجام نشد.");
    }

    await stateClear(id);
    return showPayment(ctx, order);
  }

  // حجم دلخواه
  if (state.type === "custom_gb") {
    const gb = parseNumber(text);

    if (gb < 1 || gb > 10000) {
      return ctx.reply("حجم باید عددی بین ۱ تا ۱۰۰۰۰ باشد.");
    }

    await askServiceName(ctx, gb, 0, true);
    return;
  }

  // شارژ کیف پول
  if (state.type === "topup_amount") {
    const amount = parseNumber(text);

    if (amount < 1000) {
      return ctx.reply("مبلغ باید حداقل ۱۰۰۰ تومان باشد.");
    }

    const order = await createOrder({
      telegram_id: id,
      package_gb: null,
      price: amount,
      service_name: "شارژ کیف پول",
      payment_method: "wallet_topup",
      status: "pending"
    });

    if (!order) {
      return ctx.reply("ثبت درخواست انجام نشد.");
    }

    return cardInstructions(ctx, order);
  }

  // تمدید سرویس
  if (state.type === "renew_name") {
    const { data: service } = await db.from("services")
      .select("*")
      .eq("telegram_id", id)
      .eq("service_name", text)
      .eq("status", "active")
      .maybeSingle();

    if (!service) {
      return ctx.reply("سرویسی با این نام پیدا نشد. نام را دقیق وارد کنید.");
    }

    const order = await createOrder({
      telegram_id: id,
      package_gb: service.volume_gb,
      price: 0,
      service_name: service.service_name,
      payment_method: "renewal_request",
      status: "renewal_requested"
    });

    if (!order) {
      return ctx.reply("ثبت درخواست تمدید انجام نشد.");
    }

    await stateClear(id);

    await ctx.reply(
      "درخواست تمدید شما برای مدیریت ارسال شد.",
      keyboard
    );

    await sendAdmin(
      `🗂️ درخواست تمدید\n\n` +
      `شماره سفارش: ${order.id}\n` +
      `کاربر: ${id}\n` +
      `سرویس: ${clean(service.service_name)}\n` +
      `حجم: ${money(service.volume_gb)} گیگ`,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            "✅ ثبت تمدید",
            `renew_${order.id}`
          )
        ]
      ])
    );

    return;
  }

  // دریافت کانفیگ توسط مدیر
  if (admin(ctx) && state.type === "admin_config") {
    const config = text.trim();
    const orderId = state.orderId;

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", orderId)
      .eq("status", "paid")
      .maybeSingle();

    if (!order) {
      await stateClear(id);
      return ctx.reply("سفارش پرداخت‌شده پیدا نشد.");
    }

    const { error } = await db.from("services").insert({
      telegram_id: order.telegram_id,
      service_name: order.service_name,
      volume_gb: order.package_gb,
      config_link: config,
      status: "active"
    });

    if (error) {
      console.error(error.message);
      return ctx.reply("ثبت سرویس با خطا مواجه شد.");
    }

    await db.from("orders")
      .update({ status: "completed" })
      .eq("id", orderId);

    await stateClear(id);

    await bot.telegram.sendMessage(
      order.telegram_id,
      `🎉 کانفیگ شما آماده شد!\n\n` +
      `نام سرویس: ${clean(order.service_name)}\n` +
      `حجم: ${money(order.package_gb)} گیگ\n\n` +
      `لینک اتصال:\n${config}`
    );

    return ctx.reply("✅ کانفیگ برای مشتری ارسال شد.");
  }

  // تعیین قیمت حجم دلخواه توسط مدیر
  if (admin(ctx) && state.type === "admin_price") {
    const price = parseNumber(text);

    if (price < 1) {
      return ctx.reply("قیمت معتبر وارد کنید.");
    }

    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", state.orderId)
      .eq("status", "custom_quote_requested")
      .maybeSingle();

    if (!order) {
      await stateClear(id);
      return ctx.reply("درخواست پیدا نشد.");
    }

    await db.from("orders")
      .update({
        price,
        status: "pending"
      })
      .eq("id", order.id);

    await stateClear(id);

    await bot.telegram.sendMessage(
      order.telegram_id,
      `💎 قیمت حجم دلخواه شما مشخص شد.\n\n` +
      `حجم: ${money(order.package_gb)} گیگ\n` +
      `مبلغ: ${money(price)} تومان\n` +
      `نام سرویس: ${clean(order.service_name)}\n\n` +
      "روش پرداخت را انتخاب کنید:",
      paymentButtons(order.id)
    );

    return ctx.reply("قیمت برای مشتری ارسال شد.");
  }

  // ثبت تمدید توسط مدیر
  if (admin(ctx) && state.type === "admin_renew") {
    const { data: order } = await db.from("orders")
      .select("*")
      .eq("id", state.orderId)
      .eq("status", "renewal_requested")
      .maybeSingle();

    if (!order) {
      await stateClear(id);
      return ctx.reply("درخواست تمدید پیدا نشد.");
    }

    await db.from("orders")
      .update({ status: "completed" })
      .eq("id", order.id);

    await stateClear(id);

    await bot.telegram.sendMessage(
      order.telegram_id,
      `درخواست تمدید سرویس ${clean(order.service_name)} بررسی شد.\nبرای دریافت جزئیات با پشتیبانی ${SUPPORT} ارتباط بگیرید.`
    );

    return ctx.reply("درخواست تمدید ثبت شد.");
  }
});

// تأیید رسید توسط مدیر
bot.action(/^approve_(\d+)$/, async ctx => {
  if (!admin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .maybeSingle();

  if (!order) {
    return ctx.reply("این سفارش قبلاً بررسی شده است.");
  }

  if (order.payment_method === "wallet_topup") {
    const { data: result, error } = await db.rpc(
      "approve_wallet_topup",
      { p_order_id: id }
    );

    if (error) {
      console.error(error.message);
      return ctx.reply("خطا در تأیید شارژ کیف پول.");
    }

    if (!result) {
      return ctx.reply("این رسید قبلاً بررسی شده است.");
    }

    await bot.telegram.sendMessage(
      order.telegram_id,
      `✅ شارژ کیف پول شما تأیید شد.\nمبلغ ${money(order.price)} تومان به کیف پول اضافه شد.`
    );

    return ctx.editMessageText(
      `✅ شارژ کیف پول سفارش ${id} تأیید شد.`
    );
  }

  const { data: updated, error } = await db.from("orders")
    .update({ status: "paid" })
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .select("id");

  if (error || !updated || updated.length === 0) {
    return ctx.reply("تأیید سفارش انجام نشد.");
  }

  await bot.telegram.sendMessage(
    order.telegram_id,
    "✅ پرداخت شما تأیید شد. کانفیگ پس از آماده‌سازی ارسال می‌شود."
  );

  await ctx.editMessageText(
    `✅ پرداخت سفارش ${id} تأیید شد.`,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          "📤 ارسال کانفیگ",
          `deliver_${id}`
        )
      ]
    ])
  );
});

// رد رسید
bot.action(/^reject_(\d+)$/, async ctx => {
  if (!admin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .maybeSingle();

  if (!order) {
    return ctx.reply("این سفارش قبلاً بررسی شده است.");
  }

  const { data: updated } = await db.from("orders")
    .update({ status: "rejected" })
    .eq("id", id)
    .eq("status", "awaiting_approval")
    .select("id");

  if (!updated || updated.length === 0) {
    return ctx.reply("رسید قبلاً بررسی شده است.");
  }

  await bot.telegram.sendMessage(
    order.telegram_id,
    `❌ رسید سفارش ${id} تأیید نشد.\nبرای پیگیری با پشتیبانی ${SUPPORT} ارتباط بگیرید.`
  );

  await ctx.editMessageText(`❌ رسید سفارش ${id} رد شد.`);
});

// ارسال کانفیگ
bot.action(/^deliver_(\d+)$/, async ctx => {
  if (!admin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  const id = Number(ctx.match[1]);

  const { data: order } = await db.from("orders")
    .select("*")
    .eq("id", id)
    .eq("status", "paid")
    .maybeSingle();

  if (!order) {
    return ctx.reply("سفارش پرداخت‌شده پیدا نشد.");
  }

  await stateSet(ctx.from.id, {
    type: "admin_config",
    orderId: id
  });

  await ctx.reply(
    `لینک کانفیگ سفارش ${id} را به صورت پیام متنی ارسال کنید.`
  );
});

// تعیین قیمت
bot.action(/^price_(\d+)$/, async ctx => {
  if (!admin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  await stateSet(ctx.from.id, {
    type: "admin_price",
    orderId: Number(ctx.match[1])
  });

  await ctx.reply(
    `قیمت نهایی سفارش ${ctx.match[1]} را به تومان وارد کنید.`
  );
});

// تمدید
bot.action(/^renew_(\d+)$/, async ctx => {
  if (!admin(ctx)) return ctx.answerCbQuery("دسترسی ندارید.");

  await ctx.answerCbQuery();

  await stateSet(ctx.from.id, {
    type: "admin_renew",
    orderId: Number(ctx.match[1])
  });

  await ctx.reply(
    "برای ثبت تمدید، یک پیام متنی بفرستید."
  );
});

bot.catch((err, ctx) => {
  console.error("BOT ERROR:", err);

  if (ctx) {
    ctx.reply("خطای موقت رخ داد. لطفاً دوباره تلاش کنید.")
      .catch(() => {});
  }
});

app.get("/", (req, res) => {
  res.send("TAWOVPN Bot is running.");
});

if (process.env.RENDER_EXTERNAL_URL) {
  if (!WEBHOOK_SECRET) {
    throw new Error("WEBHOOK_SECRET is missing");
  }

  const path = `/telegram/${WEBHOOK_SECRET}`;

  app.post(path, async (req, res) => {
    try {
      await bot.handleUpdate(req.body);
      res.sendStatus(200);
    } catch (error) {
      console.error("Webhook:", error);
      res.sendStatus(500);
    }
  });

  app.listen(PORT, async () => {
    try {
      await bot.telegram.setWebhook(
        `${process.env.RENDER_EXTERNAL_URL}${path}`
      );
      console.log("TAWOVPN webhook started");
    } catch (error) {
      console.error("Webhook setup:", error);
    }
  });
} else {
  app.listen(PORT, () => {
    console.log("TAWOVPN server started");
  });

  bot.launch()
    .then(() => console.log("TAWOVPN polling started"))
    .catch(console.error);
}

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
