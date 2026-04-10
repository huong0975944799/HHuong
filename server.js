const http = require("http");
const fs = require("fs");
const path = require("path");
const https = require("https");

const HOST = "127.0.0.1";
const PORT = process.env.PORT || 3000;

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  res.end(JSON.stringify(data));
}

function sendTelegramMessage(text) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text
    });

    const req = https.request(
      {
        hostname: "api.telegram.org",
        path: `/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload)
        }
      },
      (resp) => {
        let body = "";
        resp.on("data", (chunk) => {
          body += chunk;
        });
        resp.on("end", () => {
          try {
            const parsed = JSON.parse(body || "{}");
            if (!parsed.ok) {
              reject(new Error(parsed.description || "Telegram API error"));
              return;
            }
            resolve(parsed);
          } catch (err) {
            reject(err);
          }
        });
      }
    );

    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function handleStatic(req, res) {
  const requestPath = req.url === "/" ? "/index.html" : req.url;
  const safePath = path.normalize(requestPath).replace(/^\.+/, "");
  const filePath = path.join(process.cwd(), safePath);

  if (!filePath.startsWith(process.cwd())) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/send-message") {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      sendJson(res, 500, {
        ok: false,
        description: "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in server environment"
      });
      return;
    }

    let rawBody = "";
    req.on("data", (chunk) => {
      rawBody += chunk;
      if (rawBody.length > 1e6) {
        req.destroy();
      }
    });

    req.on("end", async () => {
      try {
        const body = JSON.parse(rawBody || "{}");
        const name = String(body.name || "").trim();
        const message = String(body.message || "").trim();

        if (!name || !message) {
          sendJson(res, 400, { ok: false, description: "Missing required fields" });
          return;
        }

        const text = [
          "[Digital Profile] Có lời nhắn mới",
          `Tên: ${name}`,
          "Nội dung:",
          message
        ].join("\n");

        await sendTelegramMessage(text);
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendJson(res, 500, { ok: false, description: error.message });
      }
    });

    return;
  }

  if (req.method === "GET") {
    handleStatic(req, res);
    return;
  }

  res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Method not allowed");
});

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
  console.log("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID before sending messages.");
});
