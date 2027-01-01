const express = require("express");
const { randomUUID } = require("node:crypto");
const { performance } = require("node:perf_hooks");

const app = express();
const PORT = Number.parseInt(process.env.PORT || "3000", 10);

app.disable("x-powered-by");
app.locals.isShuttingDown = false;

// Attach a server-generated correlation ID and emit one structured log per response.
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();

  res.setHeader("X-Request-ID", requestId);
  res.on("finish", () => {
    // Exclude the query string: it may contain tokens or other sensitive values.
    console.log(JSON.stringify({
      event: "http_request",
      request_id: requestId,
      method: req.method,
      path: req.path,
      status_code: res.statusCode,
      duration_ms: Number((performance.now() - startedAt).toFixed(2))
    }));
  });

  next();
});


app.get("/", (_req, res) => {
  res.json({
    message: "Node.js app running on ECS!",
    environment: process.env.NODE_ENV || "production"
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy"
  });
});

// Keep readiness separate so traffic routing can evolve independently of liveness.
app.get("/ready", (_req, res) => {
  if (app.locals.isShuttingDown) {
    return res.status(503).json({ status: "shutting_down" });
  }

  return res.status(200).json({ status: "ready" });
});

app.get("/api", (_req, res) => {
  res.json({
    service: "ecs-dynatrace-node-app",
    timestamp: new Date().toISOString()
  });
});

// Keep the Express app importable for tests and local tooling.
if (require.main === module) {
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });

  const shutdown = (signal) => {
    if (app.locals.isShuttingDown) {
      return;
    }

    // Fail ALB readiness before closing the listener so traffic can drain.
    app.locals.isShuttingDown = true;
    console.log(`${signal} received; marking the app unready and closing HTTP server`);

    server.close((error) => {
      if (error) {
        console.error("Failed to close HTTP server cleanly:", error);
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

module.exports = app;
