import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import createMemoryStore from "memorystore";
import helmet from "helmet";
import cors from "cors";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { hipaaAuditMiddleware } from "./middleware/hipaa-audit";
import { startAutoRefreshScheduler } from "./scheduler";
import { generateMissingArticles } from "./generate-missing-articles";
import { generateNewArticles } from "./generate-new-articles";
import { generatePodcasts } from "./generate-podcasts";
import { preGenerateAllPodcastAudio } from "./generate-audio";
import { promises as fsPromises } from "fs";
import pathModule from "path";
import { storage } from "./storage";
import { isVerifiedCrawler } from "./seo/crawlers";

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = [
  'https://privateinhomecaregiver.com',
  'https://www.privateinhomecaregiver.com',
  ...(process.env.NODE_ENV === 'development' ? ['http://localhost:5000', 'http://127.0.0.1:5000'] : [])
];

const isReplitDevOrigin = (origin: string) =>
  process.env.NODE_ENV === 'development' && /\.replit\.(dev|app)$/.test(new URL(origin).hostname);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || (origin && isReplitDevOrigin(origin))) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked origin: ${origin}`);
      callback(new Error('Origin not allowed by CORS policy'), false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        "https://www.google.com",
        "https://www.gstatic.com",
        "https://www.googletagmanager.com",
        "https://fonts.googleapis.com"
      ],
      scriptSrcElem: [
        "'self'",
        "'unsafe-inline'",
        "https://www.google.com",
        "https://www.gstatic.com",
        "https://www.googletagmanager.com",
        "https://fonts.googleapis.com"
      ],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: [
        "'self'",
        "'unsafe-inline'",
        "https://fonts.googleapis.com"
      ],
      fontSrc: [
        "'self'",
        "https://fonts.gstatic.com"
      ],
      imgSrc: [
        "'self'",
        "data:",
        "https:",
        "blob:"
      ],
      frameSrc: [
        "'self'",
        "https://www.google.com",
        "https://www.youtube.com",
        "https://www.openstreetmap.org"
      ],
      connectSrc: [
        "'self'",
        "https://www.google.com",
        "https://www.google-analytics.com",
        "https://www.googletagmanager.com",
        "https://analytics.google.com"
      ],
      mediaSrc: [
        "'self'",
        "blob:"
      ],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === "production" ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  frameguard: {
    action: 'deny'
  },
  xssFilter: true,
  noSniff: true,
  referrerPolicy: {
    policy: 'strict-origin-when-cross-origin'
  },
  permittedCrossDomainPolicies: false,
}));

app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  next();
});

const ipLocationCache = new Map<string, { country: string; allowed: boolean; timestamp: number }>();
const IP_CACHE_TTL = 60 * 60 * 1000; // 1 hour
const IP_CACHE_MAX_SIZE = 10000;

function cleanIPCache() {
  const now = Date.now();
  const entries = Array.from(ipLocationCache.entries());
  for (const [ip, entry] of entries) {
    if (now - entry.timestamp > IP_CACHE_TTL) {
      ipLocationCache.delete(ip);
    }
  }

  if (ipLocationCache.size > IP_CACHE_MAX_SIZE) {
    const entries = Array.from(ipLocationCache.entries());
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
    const toDelete = entries.slice(0, entries.length - IP_CACHE_MAX_SIZE);
    toDelete.forEach(([ip]) => ipLocationCache.delete(ip));
  }
}

function isPrivateIP(ip: string): boolean {
  let normalizedIP = ip.replace(/:\d+$/, '');

  if (normalizedIP.startsWith('::ffff:')) {
    normalizedIP = normalizedIP.substring(7);
  }

  if (normalizedIP === '::1' || normalizedIP === '127.0.0.1') {
    return true;
  }

  if (normalizedIP.startsWith('fe80:') || normalizedIP.startsWith('fc00:') || normalizedIP.startsWith('fd')) {
    return true;
  }

  const parts = normalizedIP.split('.');
  if (parts.length === 4) {
    const first = parseInt(parts[0], 10);
    const second = parseInt(parts[1], 10);

    if (first === 10) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    if (first === 192 && second === 168) return true;
    if (first === 127) return true;
    if (first === 169 && second === 254) return true;
  }

  return false;
}

function getClientIP(req: Request): string {
  const trustedProxyHeader = process.env.TRUSTED_PROXY_HEADER;

  if (trustedProxyHeader && req.headers[trustedProxyHeader.toLowerCase()]) {
    const headerValue = req.headers[trustedProxyHeader.toLowerCase()];
    const ip = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    if (ip && !isPrivateIP(ip)) {
      return ip.split(',')[0].trim();
    }
  }

  const directIP = req.ip || req.socket.remoteAddress || '';
  if (!isPrivateIP(directIP)) {
    return directIP;
  }

  return '';
}

let lastCacheCleanup = Date.now();
const CACHE_CLEANUP_INTERVAL = 15 * 60 * 1000; // 15 minutes

async function checkIPLocation(ip: string): Promise<{ country: string; allowed: boolean }> {
  if (Date.now() - lastCacheCleanup > CACHE_CLEANUP_INTERVAL) {
    cleanIPCache();
    lastCacheCleanup = Date.now();
  }

  const cached = ipLocationCache.get(ip);
  if (cached && Date.now() - cached.timestamp < IP_CACHE_TTL) {
    return { country: cached.country, allowed: cached.allowed };
  }

  try {
    const response = await fetch(`https://ip-api.com/json/${ip}?fields=status,country,countryCode`);
    const data = await response.json();

    if (data.status === 'success') {
      const isUS = data.countryCode === 'US';
      const result = { country: data.country, allowed: isUS, timestamp: Date.now() };
      ipLocationCache.set(ip, result);
      return { country: result.country, allowed: result.allowed };
    }

    console.warn('[GEOLOCATION] IP lookup failed:', data);
    return { country: 'Unknown', allowed: true };
  } catch (error) {
    console.error('[GEOLOCATION] Error checking IP location:', error);
    return { country: 'Unknown', allowed: true };
  }
}

app.use(async (req, res, next) => {
  const enableGeoBlocking = process.env.ENABLE_GEO_BLOCKING === 'true';

  if (!enableGeoBlocking) {
    return next();
  }

  // Always allow health checks and internal infrastructure paths
  if (
    req.path === '/api/health' ||
    req.path === '/healthz' ||
    req.path.startsWith('/uploads/') ||
    // Crawl entry points are public everywhere.
    req.path === '/robots.txt' ||
    req.path === '/sitemap.xml' ||
    req.path === '/llms.txt' ||
    req.path.startsWith('/senior-care/')
  ) {
    return next();
  }

  const clientIP = getClientIP(req);

  if (!clientIP || isPrivateIP(clientIP)) {
    return next();
  }

  const { country, allowed } = await checkIPLocation(clientIP);

  if (!allowed && !(await isVerifiedCrawler(req.get('user-agent'), clientIP))) {
    console.warn(`[SECURITY] Access denied - Non-US IP: ${clientIP} from ${country}`);
    return res.status(403).json({
      error: 'Access denied',
      message: 'This service is only available to users in the United States.'
    });
  }

  next();
});

const PgSession = connectPgSimple(session);
const MemoryStore = createMemoryStore(session);

const sessionStore = process.env.NODE_ENV === "production" && process.env.DATABASE_URL
  ? new PgSession({
    conObject: {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes('sslmode=require') ? { rejectUnauthorized: false } : false
    },
    tableName: 'session',
    createTableIfMissing: true,
    pruneSessionInterval: 60 * 15 // Prune expired sessions every 15 minutes
  })
  : new MemoryStore({
    checkPeriod: 86400000 // Prune expired entries every 24h
  });

app.use(session({
  store: sessionStore,
  secret: process.env.SESSION_SECRET || "dev-secret-change-in-production",
  resave: false,
  saveUninitialized: false,
  rolling: true, // HIPAA: Reset session expiry on each request (activity-based timeout)
  cookie: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    sameSite: 'lax', // Changed from 'strict' to 'lax' for better compatibility with redirects and CORS
    maxAge: 15 * 60 * 1000, // HIPAA Compliance: 15-minute inactivity timeout
  },
}));

// HIPAA Audit Logging Middleware - logs all PHI access
app.use(hipaaAuditMiddleware);

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const isProd = process.env.NODE_ENV === 'production';
    const message = isProd && status >= 500
      ? "Internal Server Error"
      : (err.message || "Internal Server Error");

    console.error('[ERROR]', err);

    if (!res.headersSent) {
      res.status(status).json({ message });
    }
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
    startAutoRefreshScheduler();
    autoFixLocationPhotoUrls();
    // Generate any missing articles from the restore manifest (runs in background)
    generateMissingArticles().catch(err => console.error('[ArticleGen] Fatal error:', err));
    // Generate new SEO/GEO articles from the new manifest (runs after a short delay)
    setTimeout(() => {
      generateNewArticles().catch(err => console.error('[NewArticleGen] Fatal error:', err));
    }, 10000);
    // Generate podcast episodes for all published articles (5 parallel workers)
    // Starts 3 min after boot, then re-checks every 30 min to pick up newly written articles
    async function podcastGenerationLoop() {
      await new Promise(r => setTimeout(r, 30000)); // wait 30s for DB to be ready
      while (true) {
        try { await generatePodcasts(); } catch (err) { console.error('[PodcastGen] Error:', err); }
        await new Promise(r => setTimeout(r, 1800000)); // repeat every 30 min
      }
    }
    podcastGenerationLoop();

    // Pre-generate WAV audio — only if explicitly enabled via ENABLE_AUDIO_PREGENERATION=true
    if (process.env.ENABLE_AUDIO_PREGENERATION === 'true' && process.env.GEMINI_API_KEY) {
      setTimeout(() => {
        preGenerateAllPodcastAudio().catch(err =>
          console.error("[AudioGen] Fatal error:", err)
        );
      }, 60000);
    }
  });
})();

/**
 * On startup: if a local file exists at public/location-photos/{slug}.jpg
 * but the DB still points to an external URL, update the DB automatically.
 * This lets the images committed to git auto-heal the production database.
 */
async function autoFixLocationPhotoUrls() {
  try {
    const dir = pathModule.join(process.cwd(), "public", "location-photos");
    const locations = await storage.listMaLocations();
    let fixed = 0;
    for (const loc of locations) {
      const slug = loc.slug || loc.id;
      const localPath = `/location-photos/${slug}.jpg`;
      if (loc.heroImageUrl === localPath) continue; // already correct
      const filePath = pathModule.join(dir, `${slug}.jpg`);
      try {
        await fsPromises.access(filePath);
        // File exists locally — update DB to use it
        await storage.updateMaLocation(loc.id, { heroImageUrl: localPath });
        fixed++;
      } catch {
        // No local file — leave DB as-is
      }
    }
    if (fixed > 0) log(`[LocationPhotos] Auto-fixed ${fixed} location image URLs to local paths`);
  } catch (err) {
    console.error("[LocationPhotos] Auto-fix startup error:", err);
  }
}