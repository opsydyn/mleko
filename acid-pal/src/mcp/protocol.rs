//! Newline-delimited MCP stdio. The only bytes on stdout are JSON-RPC replies.
use super::{Server, schema};
use serde_json::{Value, json};
use std::io::{self, BufRead, Read, Write};

const LIMIT: usize = 65536;
const LATEST: &str = "2025-11-25";

#[derive(Default, PartialEq)]
enum State {
    #[default]
    New,
    Starting,
    Ready,
}

fn fault(id: Value, code: i32, message: &str) -> Value {
    json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}})
}

#[derive(Default)]
struct Connection {
    state: State,
}

impl Connection {
    fn receive(&mut self, server: &Server, line: &[u8]) -> Option<Value> {
        let Ok(msg) = serde_json::from_slice::<Value>(line) else {
            return Some(fault(Value::Null, -32700, "Parse error"));
        };
        let invalid = || Some(fault(Value::Null, -32600, "Invalid Request"));
        if msg["jsonrpc"] != "2.0" {
            return invalid();
        }
        let Some(method) = msg["method"].as_str() else {
            return invalid();
        };
        let Some(id) = msg.get("id") else {
            if self.state == State::Starting && method == "notifications/initialized" {
                self.state = State::Ready;
            }
            // Notifications, including unknown ones, must never execute tools.
            return None;
        };
        if !id.is_string() && !id.is_u64() && !id.is_i64() {
            return invalid();
        }
        let err = |code, reason| Some(fault(id.clone(), code, reason));
        let p = &msg["params"];
        if !p.is_object() && msg.get("params").is_some() {
            return err(-32602, "Expected object parameters");
        }
        let result = match method {
            "ping" => json!({}),
            "initialize" if self.state == State::New => {
                let Some(version) = p["protocolVersion"].as_str() else {
                    return err(-32602, "Missing protocol version");
                };
                if !p["capabilities"].is_object()
                    || !p["clientInfo"]["name"].is_string()
                    || !p["clientInfo"]["version"].is_string()
                {
                    return err(-32602, "Missing MCP client details");
                }
                self.state = State::Starting;
                let version = if version == "2025-06-18" {
                    version
                } else {
                    LATEST
                };
                json!({
                    "protocolVersion":version,"capabilities":{"tools":{"listChanged":false}},
                    "serverInfo":{"name":"acid-pal","version":env!("CARGO_PKG_VERSION")},
                    "instructions":if server.jam {super::jam::INSTRUCTIONS} else {"Inspect the score. Fork main, transform your own fork, check the diff and submit up to three variations. Use unique operation_id values for edits and reuse them only to retry identical requests. A human reviews the exported file in ACID PAL Variations. Only a human can merge."}
                })
            }
            "initialize" => return err(-32600, "Already initialized"),
            _ if self.state != State::Ready => {
                return err(
                    -32002,
                    "Initialize and send notifications/initialized first",
                );
            }
            "tools/list" => {
                if !p["cursor"].is_null() {
                    return err(-32602, "Invalid cursor");
                }
                json!({"tools":schema::tools(server.jam)})
            }
            "tools/call" => {
                let Some(name) = p["name"].as_str() else {
                    return err(-32602, "Expected a tool name");
                };
                if !schema::tools(server.jam).iter().any(|t| t["name"] == name) {
                    return err(-32602, "Unknown tool");
                }
                let args = p.get("arguments").cloned().unwrap_or_else(|| json!({}));
                if !args.is_object() {
                    return err(-32602, "Tool arguments must be an object");
                }
                match server.call(name, args) {
                    Ok(out) => {
                        json!({"content":[{"type":"text","text":out.to_string()}],"structuredContent":out,"isError":false})
                    }
                    Err(e) => {
                        json!({"content":[{"type":"text","text":e.to_string()}],"isError":true})
                    }
                }
            }
            _ => return err(-32601, "Method not found"),
        };
        Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
    }
}

pub(super) fn serve(
    server: &Server,
    mut input: impl BufRead,
    mut output: impl Write,
) -> io::Result<()> {
    let mut connection = Connection::default();
    let mut line = Vec::new();
    loop {
        line.clear();
        let n = (&mut input)
            .take((LIMIT + 1) as u64)
            .read_until(b'\n', &mut line)?;
        if n == 0 {
            return Ok(());
        }
        let response = if n > LIMIT {
            if !line.ends_with(b"\n") {
                input.skip_until(b'\n')?;
            }
            Some(fault(Value::Null, -32600, "Request exceeds 64 KiB"))
        } else {
            connection.receive(server, &line)
        };
        if let Some(value) = response {
            serde_json::to_writer(&mut output, &value)?;
            output.write_all(b"\n")?;
            output.flush()?;
        }
    }
}
