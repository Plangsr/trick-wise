import https from 'node:https';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

export const LIMITS = Object.freeze({
  TITLE: 256,
  DESCRIPTION: 4000,
  COMMIT_MSG: 400,
  FIELD_NAME: 256,
  FIELD_VALUE: 1000,
  FOOTER: 2048,
});

export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RETRY_AFTER_MS = 5_000;
export const DEFAULT_RETRY_DELAY_MS = 1_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const WEBHOOK_PATH_PREFIX = '/api/webhooks/';

/**
 * Truncates text safely to at most `maxLen` UTF-16 code units without splitting
 * Unicode surrogate pairs. Appends `…` when text is clipped.
 */
export function truncateText(value, maxLen) {
  const limit = Number.isFinite(maxLen) ? Math.floor(maxLen) : 0;
  if (limit <= 0) {
    return '';
  }

  const text = String(value ?? '');
  if (text.length <= limit) {
    return text;
  }

  const ellipsis = '…';
  if (limit === 1) {
    return ellipsis;
  }

  const targetLen = limit - ellipsis.length;
  let result = '';
  for (const ch of text) {
    if (result.length + ch.length > targetLen) {
      break;
    }
    result += ch;
  }
  return result + ellipsis;
}

/**
 * Validates that a Discord webhook URL uses HTTPS, targets an official Discord
 * host, has no embedded credentials or unexpected port, and starts with
 * `/api/webhooks/` to guard against SSRF.
 */
export function validateWebhookUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return { valid: false, reason: 'Webhook URL is empty or missing.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Invalid webhook URL format.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook URL must use https: protocol.' };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return { valid: false, reason: 'Webhook URL must not include credentials.' };
  }

  if (parsed.port !== '' && parsed.port !== '443') {
    return { valid: false, reason: 'Webhook URL must use standard HTTPS port 443.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_DISCORD_HOSTS.has(hostname)) {
    return { valid: false, reason: 'Webhook host is not an allowed Discord domain.' };
  }

  if (
    !parsed.pathname.startsWith(WEBHOOK_PATH_PREFIX) ||
    parsed.pathname.length <= WEBHOOK_PATH_PREFIX.length
  ) {
    return { valid: false, reason: 'Webhook path must start with /api/webhooks/ followed by an identifier.' };
  }

  return { valid: true, url: parsed };
}

/**
 * Parses `Retry-After` header (seconds or HTTP-date) or JSON `retry_after`
 * field (seconds), clamping to `[0, maxMs]` with a safe default fallback.
 */
export function parseRetryAfterMs(headerValue, bodyRetryAfterSeconds, maxMs = MAX_RETRY_AFTER_MS) {
  const cap = Number.isFinite(maxMs) && maxMs >= 0 ? maxMs : MAX_RETRY_AFTER_MS;

  if (headerValue !== undefined && headerValue !== null) {
    const raw = String(Array.isArray(headerValue) ? headerValue[0] : headerValue).trim();
    if (raw !== '') {
      const numeric = Number(raw);
      if (Number.isFinite(numeric)) {
        return Math.min(cap, Math.max(0, Math.ceil(numeric * 1000)));
      }
      const dateMs = Date.parse(raw);
      if (Number.isFinite(dateMs)) {
        return Math.min(cap, Math.max(0, dateMs - Date.now()));
      }
    }
  }

  if (bodyRetryAfterSeconds !== undefined && bodyRetryAfterSeconds !== null) {
    const numeric = Number(bodyRetryAfterSeconds);
    if (Number.isFinite(numeric)) {
      return Math.min(cap, Math.max(0, Math.ceil(numeric * 1000)));
    }
  }

  return Math.min(cap, DEFAULT_RETRY_DELAY_MS);
}

function sanitizeHttpUrl(rawUrl, requireHttps = false) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return '';
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username !== '' || parsed.password !== '') {
      return '';
    }
    if (requireHttps && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function neutralizeCodeFence(text) {
  return String(text ?? '').replace(/```/g, "'''");
}

function neutralizeInlineCode(text) {
  return String(text ?? '').replace(/`/g, "'");
}

function sanitizeMarkdownUrl(url) {
  return url.replace(/\)/g, '%29').replace(/\(/g, '%28').replace(/\s+/g, '');
}

/**
 * Builds the Discord webhook payload matching Ai Agent Office's Thai/English
 * CI/CD embed layout with strict Discord length truncation.
 */
export function buildPayload(env = process.env, now = new Date()) {
  const status = String(env.DEPLOY_STATUS || 'SUCCESS').trim().toUpperCase();
  const isSuccess = status === 'SUCCESS';

  const repo = truncateText((env.REPO || env.GITHUB_REPOSITORY || 'TrickWise').trim(), 120);
  const branch = truncateText(neutralizeInlineCode((env.BRANCH || env.GITHUB_REF_NAME || 'main').trim()), 120);
  const author = truncateText(neutralizeInlineCode((env.COMMIT_AUTHOR || env.GITHUB_ACTOR || 'Developer').trim()), 120);
  const commitSha = truncateText(neutralizeInlineCode((env.COMMIT_SHA || '0000000').trim()).slice(0, 7), 12);

  const rawCommitMsg = (env.COMMIT_MSG || 'Update').trim();
  const safeCommitMsg = truncateText(neutralizeCodeFence(rawCommitMsg), LIMITS.COMMIT_MSG);

  const fallbackRepoUrl = `https://github.com/${encodeURI(repo)}`;
  const commitUrl = sanitizeHttpUrl(env.COMMIT_URL) || sanitizeHttpUrl(fallbackRepoUrl);
  const liveUrl = sanitizeHttpUrl(env.LIVE_URL || env.NEXT_PUBLIC_APP_URL || '');
  const runUrl = sanitizeHttpUrl(env.RUN_URL) || sanitizeHttpUrl(`${fallbackRepoUrl}/actions`);
  const targetUrl = liveUrl || commitUrl || undefined;
  const avatarUrl = sanitizeHttpUrl(env.DISCORD_AVATAR_URL, true);

  const embedColor = isSuccess ? 0x2ecc71 : 0xe74c3c;
  const statusEmoji = isSuccess ? '🚀' : '💥';
  const statusBadge = isSuccess ? '✅ DEPLOYMENT SUCCESSFUL' : '❌ DEPLOYMENT FAILED';

  const descriptionLines = isSuccess
    ? [
        '🌐 **ระบบ TrickWise ได้ทำการ Build & Verify สำเร็จและพร้อมใช้งานแล้ว!**',
        '',
        '```yaml',
        'Status: 200 OK - Production Ready',
        `Target: ${truncateText(neutralizeCodeFence(liveUrl || `${repo} (${branch})`), 300)}`,
        `Commit: ${safeCommitMsg}`,
        '```',
      ]
    : [
        '⚠️ **การ Build / Deploy ระบบ TrickWise ขัดข้อง กรุณาตรวจสอบบันทึกข้อผิดพลาด**',
        '',
        '```yaml',
        'Status: Build / Deploy Error',
        `Commit: ${safeCommitMsg}`,
        '```',
      ];

  const links = [];
  if (liveUrl) {
    links.push(`[🌐 เปิดหน้าเว็บที่ Deploy แล้ว](${sanitizeMarkdownUrl(liveUrl)})`);
  } else if (commitUrl) {
    links.push(`[📦 ดู Repository](${sanitizeMarkdownUrl(commitUrl)})`);
  }
  if (runUrl) {
    links.push(`[📜 ดูบันทึก CI/CD Logs](${sanitizeMarkdownUrl(runUrl)})`);
  }
  const quickLinks = links.length > 0 ? links.join('  •  ') : 'ไม่มีลิงก์ตรวจสอบ';

  const fields = [
    {
      name: truncateText('📡 สถานะระบบ (Live Status)', LIMITS.FIELD_NAME),
      value: truncateText(isSuccess ? '🟢 **ONLINE & READY**' : '🔴 **FAILED / OFFLINE**', LIMITS.FIELD_VALUE),
      inline: true,
    },
    {
      name: truncateText('🌿 สาขา & คอมมิต', LIMITS.FIELD_NAME),
      value: truncateText(`\`${branch}\` (\`${commitSha}\`)`, LIMITS.FIELD_VALUE),
      inline: true,
    },
    {
      name: truncateText('👤 ผู้ทำรายการ', LIMITS.FIELD_NAME),
      value: truncateText(`\`${author}\``, LIMITS.FIELD_VALUE),
      inline: true,
    },
    {
      name: truncateText('🔗 ลิงก์ตรวจสอบด่วน', LIMITS.FIELD_NAME),
      value: truncateText(quickLinks, LIMITS.FIELD_VALUE),
      inline: false,
    },
  ];

  const embed = {
    title: truncateText(`${statusEmoji} ${statusBadge}`, LIMITS.TITLE),
    ...(targetUrl ? { url: targetUrl } : {}),
    color: embedColor,
    description: truncateText(descriptionLines.join('\n'), LIMITS.DESCRIPTION),
    fields,
    footer: {
      text: truncateText('TrickWise CI/CD Watcher • Deploy Notifier', LIMITS.FOOTER),
    },
    timestamp: (now instanceof Date ? now : new Date(now)).toISOString(),
  };

  return {
    username: 'TrickWise Deploy Notifier',
    ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
    embeds: [embed],
  };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function postJsonOnce(urlObj, bodyBuffer, { requestImpl = https.request, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishResolve = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const finishReject = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    const req = requestImpl(
      {
        protocol: urlObj.protocol,
        hostname: urlObj.hostname,
        port: urlObj.port || 443,
        path: urlObj.pathname + urlObj.search,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': bodyBuffer.length,
        },
      },
      (res) => {
        const statusCode = Number(res.statusCode || 0);
        const headers = res.headers || {};
        const chunks = [];
        let bytesRead = 0;

        res.on('data', (chunk) => {
          if (statusCode === 429 && bytesRead < MAX_RESPONSE_BYTES) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            const remaining = MAX_RESPONSE_BYTES - bytesRead;
            chunks.push(buf.length > remaining ? buf.subarray(0, remaining) : buf);
            bytesRead += Math.min(buf.length, remaining);
          }
          // Non-429 bytes are intentionally discarded to drain the socket cleanly.
        });

        res.on('end', () => {
          let retryAfterBodySeconds;
          if (statusCode === 429 && chunks.length > 0) {
            try {
              const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
              if (parsed && typeof parsed.retry_after === 'number') {
                retryAfterBodySeconds = parsed.retry_after;
              }
            } catch {
              // Ignore non-JSON bodies on 429 responses.
            }
          }
          finishResolve({ statusCode, headers, retryAfterBodySeconds });
        });

        res.on('error', () => {
          finishReject(new Error('Discord webhook response stream error.'));
        });
      }
    );

    if (typeof req.setTimeout === 'function') {
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`Discord webhook request timed out after ${timeoutMs}ms.`));
      });
    }

    req.on('error', (err) => {
      // Avoid leaking request URL/path tokens in error logs.
      const code = err && typeof err.code === 'string' ? err.code : '';
      const message =
        err && typeof err.message === 'string' && err.message.startsWith('Discord webhook request timed out')
          ? err.message
          : `Discord webhook request failed${code ? ` (${code})` : ''}.`;
      finishReject(new Error(message));
    });

    req.write(bodyBuffer);
    req.end();
  });
}

/**
 * Sends a validated Discord webhook payload with a 10s timeout, response
 * draining, and a single retry on HTTP 429 (honoring capped `Retry-After`)
 * or transient 5xx responses.
 */
export async function sendDiscordWebhook(webhookUrl, payload, options = {}) {
  const validation = validateWebhookUrl(webhookUrl);
  if (!validation.valid) {
    throw new Error(`Invalid DISCORD_WEBHOOK: ${validation.reason}`);
  }

  const sleepImpl = options.sleepImpl || defaultSleep;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? MAX_RETRY_AFTER_MS;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const requestImpl = options.requestImpl || https.request;

  const bodyBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await postJsonOnce(validation.url, bodyBuffer, { requestImpl, timeoutMs });
    const { statusCode, headers, retryAfterBodySeconds } = result;

    if (statusCode >= 200 && statusCode < 300) {
      return { ok: true, statusCode, attempts: attempt };
    }

    const isRetryable = statusCode === 429 || (statusCode >= 500 && statusCode < 600);
    if (isRetryable && attempt < maxAttempts) {
      const delayMs = parseRetryAfterMs(headers['retry-after'], retryAfterBodySeconds, maxRetryAfterMs);
      await sleepImpl(delayMs);
      continue;
    }

    return { ok: false, statusCode, attempts: attempt };
  }

  return { ok: false, statusCode: 0, attempts: maxAttempts };
}

export async function main(env = process.env) {
  const webhookUrl = env.DISCORD_WEBHOOK;
  if (!webhookUrl || String(webhookUrl).trim() === '') {
    console.log('No DISCORD_WEBHOOK secret provided. Skipping Discord notification.');
    return 0;
  }

  const payload = buildPayload(env);
  try {
    const result = await sendDiscordWebhook(webhookUrl, payload);
    if (result.ok) {
      console.log(`Successfully sent Discord deployment notification (HTTP ${result.statusCode}, attempts: ${result.attempts}).`);
      return 0;
    }
    console.error(`Failed to send Discord notification (HTTP ${result.statusCode}, attempts: ${result.attempts}).`);
    return 1;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected Discord notification error.';
    console.error(msg);
    return 1;
  }
}

function isDirectExecution() {
  if (!process.argv[1]) {
    return false;
  }
  const entryHref = pathToFileURL(path.resolve(process.argv[1])).href;
  const currentHref = import.meta.url;
  if (process.platform === 'win32') {
    return entryHref.toLowerCase() === currentHref.toLowerCase();
  }
  return entryHref === currentHref;
}

if (isDirectExecution()) {
  main().then((exitCode) => {
    process.exitCode = exitCode;
  });
}
