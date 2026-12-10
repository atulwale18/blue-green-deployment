const http = require("http");
const PORT = Number(process.env.PORT || 3000);
const APP_VERSION = process.env.APP_VERSION || "1.0.0";
const COLOR = process.env.DEPLOYMENT_COLOR || "blue";

http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/ready") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "healthy", version: APP_VERSION, color: COLOR }));
  }
  if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><html><head><title>Blue-Green Demo</title></head>
      <body><h1>Blue-Green Deployment Demo</h1><p>Version: ${APP_VERSION}</p>
      <p>Environment: ${COLOR}</p><p>Running on Kubernetes.</p></body></html>`);
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
}).listen(PORT, "0.0.0.0", () => {
  console.log(`App listening on ${PORT}; version=${APP_VERSION}; color=${COLOR}`);
});
