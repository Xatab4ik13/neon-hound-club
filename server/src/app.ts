import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import formbody from "@fastify/formbody";
import { logRuntimeConfig } from "./lib/runtime-config.js";

export async function buildApp() {
  const app = Fastify({
    logger: {
      transport:
        process.env.NODE_ENV === "production"
          ? undefined
          : { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } },
    },
    trustProxy: true,
  });

  logRuntimeConfig(app.log);

  // Разрешённые источники:
  // - прод (hhr.pro и поддомены)
  // - Lovable preview / lovableproject домены
  // - localhost для разработки
  // - всё, что явно задано в FRONTEND_ORIGIN / EXTRA_CORS_ORIGINS (через запятую)
  const envOrigins = [
    process.env.FRONTEND_ORIGIN,
    ...(process.env.EXTRA_CORS_ORIGINS?.split(",") ?? []),
  ]
    .map((s) => s?.trim())
    .filter((s): s is string => !!s);
  const allowedHostPatterns = [
    /^https?:\/\/(.+\.)?hhr\.pro$/,
    /^https?:\/\/(.+\.)?lovable\.app$/,
    /^https?:\/\/(.+\.)?lovableproject\.com$/,
    /^https?:\/\/localhost(:\d+)?$/,
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  ];

  await app.register(cors, {
    origin: (origin, cb) => {
      // Запросы без Origin (curl, server-to-server) пропускаем.
      if (!origin) return cb(null, true);
      if (envOrigins.includes(origin)) return cb(null, true);
      if (allowedHostPatterns.some((rx) => rx.test(origin))) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-PWA", "Accept"],
  });

  await app.register(cookie);

  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? "dev-only-secret-change-me",
    cookie: { cookieName: "hh_sid", signed: false },
  });

  await app.register(rateLimit, {
    max: 200,
    timeWindow: "1 minute",
    // Картинки (/media) не считаем: лента розыгрыша грузит тысячи аватарок,
    // и лимит выбивал проверку сессии → выкидывало из аккаунта.
    allowList: (req) => req.url.startsWith("/media"),
  });

  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });
  await app.register(formbody);

  const healthPayload = () => ({ ok: true, ts: Date.now() });
  app.get("/healthz", async () => healthPayload());
  app.get("/health", async () => healthPayload());

  // Режим обслуживания (MAINTENANCE_MODE=1): пока старая база не восстановлена,
  // работает только Telegram-страница и админка — новые аккаунты не создаются.
  if (process.env.MAINTENANCE_MODE === "1") {
    const allowed = ["/api/v1/tg", "/api/v1/admin", "/api/v1/auth/admin", "/api/v1/payments/raif/webhook", "/api/v1/dadata", "/api/v1/cdek", "/api/v1/system", "/media"];
    app.addHook("onRequest", async (req, reply) => {
      const url = req.url.split("?")[0]!;
      if (!url.startsWith("/api/") && !url.startsWith("/media")) return;
      if (allowed.some((p) => url.startsWith(p))) return;
      return reply.code(503).send({ error: "maintenance", message: "HHR временно не работает — всё доступно в Telegram: @hhr_probot" });
    });
    app.log.warn("MAINTENANCE_MODE is on");
  }

  const { authRoutes } = await import("./routes/auth.js");
  await app.register(authRoutes, { prefix: "/api/v1/auth" });

  const { ticketsRoutes, adminTicketsRoutes } = await import("./routes/tickets.js");
  await app.register(ticketsRoutes, { prefix: "/api/v1/tickets" });
  await app.register(adminTicketsRoutes, { prefix: "/api/v1/admin/tickets" });

  const { shopRoutes, adminShopRoutes } = await import("./routes/shop.js");
  await app.register(shopRoutes, { prefix: "/api/v1/shop" });
  await app.register(adminShopRoutes, { prefix: "/api/v1/admin/shop" });

  const { cartRoutes } = await import("./routes/cart.js");
  await app.register(cartRoutes, { prefix: "/api/v1/cart" });

  const { passRoutes, adminPassRoutes } = await import("./routes/pass.js");
  await app.register(passRoutes, { prefix: "/api/v1/pass" });
  await app.register(adminPassRoutes, { prefix: "/api/v1/admin/pass" });

  const { rafflesRoutes, adminRafflesRoutes, adminRafflePrizesRoutes, adminRaffleScriptRoutes, bloggerRafflesRoutes } = await import("./routes/raffles.js");
  await app.register(adminRaffleScriptRoutes, { prefix: "/api/v1/admin/raffles" });
  await app.register(rafflesRoutes, { prefix: "/api/v1/raffles" });
  await app.register(adminRafflesRoutes, { prefix: "/api/v1/admin/raffles" });
  await app.register(adminRafflePrizesRoutes, { prefix: "/api/v1/admin/raffles" });
  await app.register(bloggerRafflesRoutes, { prefix: "/api/v1/blogger/raffles" });

  const { bloggerMoneyRoutes } = await import("./routes/blogger-money.js");
  await app.register(bloggerMoneyRoutes, { prefix: "/api/v1/blogger/money" });

  const { profileRoutes, garageRoutes } = await import("./routes/profile.js");
  await app.register(profileRoutes, { prefix: "/api/v1/profile" });
  await app.register(garageRoutes, { prefix: "/api/v1/garage" });

  const { bikeJournalRoutes } = await import("./routes/bike-journal.js");
  await app.register(bikeJournalRoutes, { prefix: "/api/v1/garage" });

  const { uploadsRoutes } = await import("./routes/uploads.js");
  await app.register(uploadsRoutes, { prefix: "/api/v1/uploads" });

  const { mediaRoutes } = await import("./routes/media.js");
  await app.register(mediaRoutes, { prefix: "/media" });

  const { questsRoutes, adminQuestsRoutes } = await import("./routes/quests.js");
  await app.register(questsRoutes, { prefix: "/api/v1/quests" });
  await app.register(adminQuestsRoutes, { prefix: "/api/v1/admin/quests" });

  const { adminUsersRoutes } = await import("./routes/admin-users.js");
  await app.register(adminUsersRoutes, { prefix: "/api/v1/admin/users" });

  const { adminStaffRoutes } = await import("./routes/admin-staff.js");
  await app.register(adminStaffRoutes, { prefix: "/api/v1/admin/staff" });


  const { invitesRoutes } = await import("./routes/invites.js");
  await app.register(invitesRoutes, { prefix: "/api/v1/invites" });

  const { xpRoutes, adminXpRoutes } = await import("./routes/xp.js");
  await app.register(xpRoutes, { prefix: "/api/v1/xp" });
  await app.register(adminXpRoutes, { prefix: "/api/v1/admin/xp" });

  const { badgesRoutes, adminBadgesRoutes } = await import("./routes/badges.js");
  await app.register(badgesRoutes, { prefix: "/api/v1/badges" });
  await app.register(adminBadgesRoutes, { prefix: "/api/v1/admin/badges" });

  const { feedRoutes, postsRoutes, adminFeedRoutes } = await import("./routes/feed.js");
  await app.register(feedRoutes, { prefix: "/api/v1/feed" });
  await app.register(postsRoutes, { prefix: "/api/v1/posts" });
  await app.register(adminFeedRoutes, { prefix: "/api/v1/admin/feed" });

  const { newsRoutes, adminNewsRoutes } = await import("./routes/news.js");
  await app.register(newsRoutes, { prefix: "/api/v1/news" });
  await app.register(adminNewsRoutes, { prefix: "/api/v1/admin/news" });

  const { adminNewsAgentRoutes } = await import("./routes/admin-news-agent.js");
  await app.register(adminNewsAgentRoutes, { prefix: "/api/v1/admin/news-agent" });

  const { pushRoutes } = await import("./routes/push.js");
  await app.register(pushRoutes, { prefix: "/api/v1/push" });

  const { adminDashboardRoutes } = await import("./routes/admin-dashboard.js");
  await app.register(adminDashboardRoutes, { prefix: "/api/v1/admin/dashboard" });

  const { adminEconomyRoutes } = await import("./routes/admin-economy.js");
  await app.register(adminEconomyRoutes, { prefix: "/api/v1/admin/economy" });

  const { adminSettingsRoutes, systemRoutes } = await import("./routes/admin-settings.js");
  await app.register(adminSettingsRoutes, { prefix: "/api/v1/admin/settings" });
  await app.register(systemRoutes, { prefix: "/api/v1/system" });

  const { hellAiRoutes } = await import("./routes/hell-ai.js");
  await app.register(hellAiRoutes, { prefix: "/api/v1/hell-ai" });

  const { adminHellAiRoutes } = await import("./routes/admin-hell-ai.js");
  await app.register(adminHellAiRoutes, { prefix: "/api/v1/admin/hell-ai" });

  const { stickersRoutes } = await import("./routes/stickers.js");
  await app.register(stickersRoutes, { prefix: "/api/v1/stickers" });

  const { paymentsRoutes } = await import("./routes/payments.js");
  await app.register(paymentsRoutes, { prefix: "/api/v1/payments" });

  const { dadataRoutes } = await import("./routes/dadata.js");
  await app.register(dadataRoutes, { prefix: "/api/v1/dadata" });

  const { cdekRoutes } = await import("./routes/cdek.js");
  await app.register(cdekRoutes, { prefix: "/api/v1/cdek" });

  const { homeBannersRoutes, adminHomeBannersRoutes } = await import("./routes/home-banners.js");
  await app.register(homeBannersRoutes, { prefix: "/api/v1/home/banners" });
  await app.register(adminHomeBannersRoutes, { prefix: "/api/v1/admin/home/banners" });

  const { supportRoutes, adminSupportRoutes } = await import("./routes/support.js");
  await app.register(supportRoutes, { prefix: "/api/v1/support" });
  await app.register(adminSupportRoutes, { prefix: "/api/v1/admin/support" });

  const { schoolRoutes, schoolInstructorRoutes, adminSchoolRoutes } = await import("./routes/school.js");
  await app.register(schoolRoutes, { prefix: "/api/v1/school" });
  await app.register(schoolInstructorRoutes, { prefix: "/api/v1/instructor" });
  await app.register(adminSchoolRoutes, { prefix: "/api/v1/admin/school" });

  const { vipChatRoutes, bloggerVipChatRoutes, adminVipChatRoutes } = await import("./routes/vip-chat.js");
  await app.register(vipChatRoutes, { prefix: "/api/v1/vip-chat" });
  await app.register(bloggerVipChatRoutes, { prefix: "/api/v1/blogger/chats" });
  await app.register(adminVipChatRoutes, { prefix: "/api/v1/admin/vip-chat" });

  // Промокоды магазина.
  const { promoRoutes, adminPromoRoutes } = await import("./routes/promo.js");
  await app.register(promoRoutes, { prefix: "/api/v1/promo" });
  await app.register(adminPromoRoutes, { prefix: "/api/v1/admin/promo" });

  const { spinRoutes, adminSpinRoutes } = await import("./routes/spin.js");
  await app.register(spinRoutes, { prefix: "/api/v1/spin" });
  await app.register(adminSpinRoutes, { prefix: "/api/v1/admin/spin" });

  // Telegram-страница tg.hhr.pro и бот @hhr_probot (папка src/telegram).
  const { tgRoutes, adminTgRoutes } = await import("./telegram/routes.js");
  await app.register(tgRoutes, { prefix: "/api/v1/tg" });
  await app.register(adminTgRoutes, { prefix: "/api/v1/admin/tg" });

  const { huntRoutes, adminHuntRoutes } = await import("./routes/hunt.js");
  await app.register(huntRoutes, { prefix: "/api/v1/hunt" });
  await app.register(adminHuntRoutes, { prefix: "/api/v1/admin/hunt" });


  // Создаём S3-бакет, если его ещё нет.
  try {
    const { ensureBucket } = await import("./lib/s3.js");
    await ensureBucket();
    app.log.info("s3 bucket ready");
  } catch (e) {
    app.log.error({ err: e }, "ensureBucket failed");
  }

  // Фоновая уборка Hell Pass: раз в 10 минут удаляем неоплаченные заявки (>1 часа)
  // и помечаем истёкшие пассы как expired.
  try {
    const { cleanupStalePendingPasses, expireOldPasses } = await import("./lib/pass.js");
    const tick = async () => {
      try {
        const removed = await cleanupStalePendingPasses();
        const expired = await expireOldPasses();
        if (removed || expired) app.log.info({ removed, expired }, "pass housekeeping");
      } catch (e) {
        app.log.error({ err: e }, "pass housekeeping failed");
      }
    };
    const timer = setInterval(tick, 10 * 60 * 1000);
    timer.unref?.();
    void tick();
  } catch (e) {
    app.log.error({ err: e }, "pass housekeeping init failed");
  }

  // Сидим стартовые квесты (идемпотентно по code).
  try {
    const { seedQuests } = await import("./lib/quests.js");
    await seedQuests();
    app.log.info("quests seeded");
  } catch (e) {
    app.log.error({ err: e }, "seedQuests failed");
  }

  // Первый админ на пустой базе: BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD.
  try {
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (email && password) {
      const { db } = await import("./db/client.js");
      const { users } = await import("./db/schema/users.js");
      const { hashPassword } = await import("./lib/auth.js");
      const { eq } = await import("drizzle-orm");
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (!u) {
        await db.insert(users).values({ email, passwordHash: await hashPassword(password), nick: "admin", role: "admin", emailVerified: true });
        app.log.warn({ email }, "bootstrap admin created");
      }
    }
  } catch (e) {
    app.log.error({ err: e }, "bootstrap admin failed");
  }

  return app;
}
