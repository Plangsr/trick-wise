import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import {
  buildPayload,
  LIMITS,
  main,
  MAX_RETRY_AFTER_MS,
  parseRetryAfterMs,
  sendDiscordWebhook,
  truncateText,
  validateWebhookUrl,
} from "../.github/scripts/notify-discord.mjs";

const SYNTHETIC_WEBHOOK_URL = [
  "https://discord",
  ".com/api/webhooks/",
  "123456789012345678",
  "/",
  "mock_token_for_unit_tests_only",
].join("");

function createMockRequestImpl(handlers) {
  let callIndex = 0;
  const calls = [];

  const requestImpl = (opts, callback) => {
    const idx = callIndex;
    callIndex += 1;
    calls.push(opts);
    const req = new EventEmitter();
    req.setTimeout = (ms, cb) => {
      req._timeoutMs = ms;
      req._timeoutCb = cb;
    };
    req.destroy = (err) => {
      queueMicrotask(() => req.emit("error", err));
    };
    req.write = (buf) => {
      req._body = buf;
    };
    req.end = () => {
      const handler = handlers[idx] ?? handlers[handlers.length - 1];
      handler({ req, callback, opts, attempt: idx + 1 });
    };
    return req;
  };

  return { requestImpl, calls };
}

function respondWith(callback, statusCode, headers = {}, body = "") {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  res.headers = headers;
  queueMicrotask(() => {
    callback(res);
    if (body) {
      res.emit("data", Buffer.from(body, "utf8"));
    }
    res.emit("end");
  });
}

describe(".github/scripts/notify-discord.mjs", () => {
  it("validateWebhookUrl allows official Discord HTTPS webhooks and blocks SSRF vectors", () => {
    assert.equal(validateWebhookUrl(SYNTHETIC_WEBHOOK_URL).valid, true);
    assert.equal(
      validateWebhookUrl(SYNTHETIC_WEBHOOK_URL.replace("discord.com", "discordapp.com")).valid,
      true,
    );
    assert.equal(
      validateWebhookUrl(SYNTHETIC_WEBHOOK_URL.replace("discord.com", "ptb.discord.com")).valid,
      true,
    );
    assert.equal(
      validateWebhookUrl(SYNTHETIC_WEBHOOK_URL.replace("discord.com", "canary.discord.com")).valid,
      true,
    );
    assert.equal(
      validateWebhookUrl(SYNTHETIC_WEBHOOK_URL.replace("discord.com/", "discord.com:443/")).valid,
      true,
    );

    const denied = [
      "",
      "not-a-url",
      SYNTHETIC_WEBHOOK_URL.replace("https://", "http://"),
      SYNTHETIC_WEBHOOK_URL.replace("discord.com", "evil.com"),
      SYNTHETIC_WEBHOOK_URL.replace("discord.com", "discord.com.evil.com"),
      SYNTHETIC_WEBHOOK_URL.replace("discord.com", "127.0.0.1"),
      SYNTHETIC_WEBHOOK_URL.replace("discord.com", "169.254.169.254"),
      SYNTHETIC_WEBHOOK_URL.replace("https://", "https://user:pass@"),
      SYNTHETIC_WEBHOOK_URL.replace("discord.com/", "discord.com:8443/"),
      "https://discord.com/api/webhooks/",
      "https://discord.com/other/path",
    ];
    for (const url of denied) {
      assert.equal(validateWebhookUrl(url).valid, false, `expected denied: ${url}`);
    }
  });

  it("truncateText handles Thai text and preserves Unicode surrogate pairs cleanly", () => {
    assert.equal(truncateText("สวัสดี TrickWise", 50), "สวัสดี TrickWise");
    const thai = "ทดสอบการตัดข้อความภาษาไทยให้ยาวเกินกำหนดมากๆเลยนะครับ";
    const cutThai = truncateText(thai, 15);
    assert.ok(cutThai.length <= 15);
    assert.ok(cutThai.endsWith("…"));

    const emojis = "🚀".repeat(10); // length 20 UTF-16 code units
    const cutEmoji = truncateText(emojis, 6); // target 5 units -> 2 rockets (4) + ellipsis (1)
    assert.equal(cutEmoji, "🚀🚀…");
    // Verify no lone surrogate code unit exists
    assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cutEmoji), false);
    assert.equal(truncateText("abc", 0), "");
    assert.equal(truncateText("abc", 1), "…");
  });

  it("parseRetryAfterMs handles headers, HTTP-date, JSON body, clamping, and defaults", () => {
    assert.equal(parseRetryAfterMs("2.5", undefined), 2500);
    assert.equal(parseRetryAfterMs("999", undefined), MAX_RETRY_AFTER_MS);
    assert.equal(parseRetryAfterMs("-5", undefined), 0);
    assert.equal(parseRetryAfterMs(undefined, 1.2), 1200);
    assert.equal(parseRetryAfterMs(undefined, 60), MAX_RETRY_AFTER_MS);
    assert.equal(parseRetryAfterMs(undefined, undefined), 1000);

    const futureDate = new Date(Date.now() + 3000).toUTCString();
    const parsedDate = parseRetryAfterMs(futureDate, undefined, 5000);
    assert.ok(parsedDate > 0 && parsedDate <= 5000);
  });

  it("buildPayload enforces Discord limits and neutralizes markdown code fences", () => {
    const payload = buildPayload(
      {
        DEPLOY_STATUS: "SUCCESS",
        REPO: "owner/trickwise",
        BRANCH: "main`rm -rf /`",
        COMMIT_AUTHOR: "tester`x`",
        COMMIT_SHA: "abcdef1234567890",
        COMMIT_MSG: "```yaml\nInjected: true\n``` " + "ข".repeat(800),
        LIVE_URL: "javascript:alert(1)",
        COMMIT_URL: "https://github.com/owner/trickwise/commit/abcdef1",
        RUN_URL: "https://github.com/owner/trickwise/actions/runs/1",
        DISCORD_AVATAR_URL: "http://insecure.example.com/avatar.png",
      },
      new Date("2026-01-01T00:00:00.000Z"),
    );

    assert.equal(payload.avatar_url, undefined);
    const embed = payload.embeds[0];
    assert.equal(embed.color, 0x2ecc71);
    assert.ok(embed.title.length <= LIMITS.TITLE);
    assert.ok(embed.description.length <= LIMITS.DESCRIPTION);
    assert.ok(embed.footer.text.length <= LIMITS.FOOTER);
    assert.equal(embed.description.includes("javascript:"), false);
    // Original triple backticks inside commit message must be neutralized to '''
    assert.equal(embed.description.includes("'''yaml"), true);
    for (const f of embed.fields) {
      assert.ok(f.name.length <= LIMITS.FIELD_NAME);
      assert.ok(f.value.length <= LIMITS.FIELD_VALUE);
    }

    const failedPayload = buildPayload({ DEPLOY_STATUS: "FAILED" });
    assert.equal(failedPayload.embeds[0].color, 0xe74c3c);
    assert.ok(failedPayload.embeds[0].title.includes("FAILED"));
  });

  it("sendDiscordWebhook returns ok on 204 in 1 attempt", async () => {
    const mock = createMockRequestImpl([({ callback }) => respondWith(callback, 204)]);
    const res = await sendDiscordWebhook(SYNTHETIC_WEBHOOK_URL, { content: "hi" }, { requestImpl: mock.requestImpl });
    assert.deepEqual(res, { ok: true, statusCode: 204, attempts: 1 });
    assert.equal(mock.calls.length, 1);
  });

  it("sendDiscordWebhook retries once on 429 honoring capped Retry-After", async () => {
    const sleeps = [];
    const mock = createMockRequestImpl([
      ({ callback }) => respondWith(callback, 429, { "retry-after": "120" }, JSON.stringify({ retry_after: 120 })),
      ({ callback }) => respondWith(callback, 204),
    ]);
    const res = await sendDiscordWebhook(
      SYNTHETIC_WEBHOOK_URL,
      { content: "retry" },
      {
        requestImpl: mock.requestImpl,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        maxRetryAfterMs: 2500,
      },
    );
    assert.deepEqual(res, { ok: true, statusCode: 204, attempts: 2 });
    assert.deepEqual(sleeps, [2500]);
  });

  it("sendDiscordWebhook caps 5xx retries at 2 attempts and does not retry 400", async () => {
    const sleeps = [];
    const mock5xx = createMockRequestImpl([
      ({ callback }) => respondWith(callback, 503),
      ({ callback }) => respondWith(callback, 502),
    ]);
    const res5xx = await sendDiscordWebhook(
      SYNTHETIC_WEBHOOK_URL,
      { content: "5xx" },
      {
        requestImpl: mock5xx.requestImpl,
        sleepImpl: async (ms) => sleeps.push(ms),
      },
    );
    assert.deepEqual(res5xx, { ok: false, statusCode: 502, attempts: 2 });
    assert.equal(sleeps.length, 1);

    const mock400 = createMockRequestImpl([({ callback }) => respondWith(callback, 400)]);
    const res400 = await sendDiscordWebhook(
      SYNTHETIC_WEBHOOK_URL,
      { content: "400" },
      {
        requestImpl: mock400.requestImpl,
        sleepImpl: async () => assert.fail("must not sleep/retry on 400"),
      },
    );
    assert.deepEqual(res400, { ok: false, statusCode: 400, attempts: 1 });
  });

  it("sendDiscordWebhook handles timeout cleanly without leaking token", async () => {
    const mockTimeout = createMockRequestImpl([
      ({ req }) => {
        req._timeoutCb();
      },
    ]);
    await assert.rejects(
      () =>
        sendDiscordWebhook(
          SYNTHETIC_WEBHOOK_URL,
          { content: "timeout" },
          { requestImpl: mockTimeout.requestImpl, timeoutMs: 25 },
        ),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /timed out after 25ms/);
        assert.equal(err.message.includes("mock_token_for_unit_tests_only"), false);
        return true;
      },
    );
  });

  it("main skips safely and returns 0 when DISCORD_WEBHOOK is empty or unset", async () => {
    assert.equal(await main({ DISCORD_WEBHOOK: "" }), 0);
    assert.equal(await main({}), 0);
  });
});
