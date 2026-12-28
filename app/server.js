const express = require("express");

const app = express();
const PORT = Number.parseInt(process.env.PORT || "3000", 10);

app.disable("x-powered-by");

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
  res.status(200).json({
    status: "ready"
  });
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
    console.log(`${signal} received; closing HTTP server`);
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
