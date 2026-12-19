// Runs the user's own Claude Code CLI (`claude -p`) and turns its
// stream-json output into simple events for the window.
// Each send is one `claude -p` run; follow-ups pass --resume <session id>
// so the conversation carries on. The prompt goes in on stdin, so no user
// text is ever put on a command line.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const MODES = ['default', 'acceptEdits', 'plan', 'bypassPermissions'];
const MODELS = ['', 'opus', 'sonnet', 'haiku', 'fable'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAD_PATH = /["&|<>^%!\r\n]/;

// Find the claude executable. On Windows the native installer gives
// claude.exe and npm gives claude.cmd (which needs a shell to start).
function resolveCli(custom) {
  if (custom) {
    if (BAD_PATH.test(custom)) throw new Error('The Claude path has characters that are not allowed.');
    if (!fs.existsSync(custom)) throw new Error('No file at the Claude path set in Settings: ' + custom);
    return { file: custom, shell: /\.(cmd|bat)$/i.test(custom) };
  }
  if (process.platform !== 'win32') return { file: 'claude', shell: false };
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const home = process.env.USERPROFILE || '';
  if (home) dirs.push(path.join(home, '.local', 'bin'));
  if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'));
  for (const name of ['claude.exe', 'claude.cmd']) {
    for (const d of dirs) {
      const f = path.join(d, name);
      if (fs.existsSync(f) && !BAD_PATH.test(f)) return { file: f, shell: name.endsWith('.cmd') };
    }
  }
  throw new Error('Could not find Claude Code. Install it (claude.ai/code) or set its path in Settings.');
}

function versionOf(custom) {
  return new Promise((resolve) => {
    let cli;
    try { cli = resolveCli(custom); } catch (e) { return resolve({ ok: false, error: e.message }); }
    const cmd = cli.shell ? `"${cli.file}"` : cli.file;
    execFile(cmd, ['--version'], { shell: cli.shell, timeout: 20000, windowsHide: true }, (err, out) => {
      if (err) resolve({ ok: false, error: 'Claude Code did not start: ' + err.message });
      else resolve({ ok: true, version: String(out).trim() });
    });
  });
}

class Run {
  constructor({ prompt, cwd, resumeId, model, mode, cliPath }, emit) {
    if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) throw new Error('Pick a working folder for this chat first.');
    if (resumeId && !UUID.test(resumeId)) throw new Error('Bad session id.');
    if (!MODELS.includes(model || '')) throw new Error('Unknown model.');
    if (!MODES.includes(mode)) throw new Error('Unknown permission mode.');
    const cli = resolveCli(cliPath);
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', mode];
    if (resumeId) args.push('--resume', resumeId);
    if (model) args.push('--model', model);
    this.emit = emit;
    this.cli = cli;
    this.seenDelta = new Set();
    this.stderr = '';
    this.finished = false;
    const cmd = cli.shell ? `"${cli.file}"` : cli.file;
    this.child = spawn(cmd, args, { cwd, shell: cli.shell, windowsHide: true, env: process.env });
    this.child.on('error', (e) => this.fail('Claude Code did not start: ' + e.message));
    this.child.stdin.on('error', () => {});
    this.child.stdin.end(prompt, 'utf8');
    let buf = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) this.line(line);
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (c) => { this.stderr = (this.stderr + c).slice(-4000); });
    this.child.on('close', (code) => {
      if (buf.trim()) this.line(buf.trim());
      if (!this.finished) {
        if (this.cancelled) this.finish({ type: 'done', cancelled: true });
        else this.fail(this.stderr.trim() || `Claude Code stopped (exit code ${code}).`);
      }
    });
  }

  line(line) {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (m.type === 'system' && m.subtype === 'init') {
      this.emit({ type: 'init', sessionId: m.session_id, model: m.model, cwd: m.cwd });
    } else if (m.type === 'stream_event' && m.event) {
      const ev = m.event;
      if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta' && !m.parent_tool_use_id) {
        const key = (m.api_message_id || 'm') + ':' + ev.index;
        this.seenDelta.add(m.api_message_id || 'm');
        this.emit({ type: 'delta', key, text: ev.delta.text });
      }
    } else if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) {
      if (m.parent_tool_use_id) return; // inner steps of a sub-agent
      const mid = m.message.id;
      m.message.content.forEach((b, idx) => {
        if (b.type === 'tool_use') this.emit({ type: 'tool', id: b.id, name: b.name, input: b.input || {} });
        else if (b.type === 'text' && b.text && !this.seenDelta.has(mid)) this.emit({ type: 'delta', key: mid + ':t' + idx, text: b.text });
      });
    } else if (m.type === 'user' && m.message && Array.isArray(m.message.content)) {
      if (m.parent_tool_use_id) return;
      for (const b of m.message.content) {
        if (b.type !== 'tool_result') continue;
        let text = '';
        if (typeof b.content === 'string') text = b.content;
        else if (Array.isArray(b.content)) text = b.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
        this.emit({ type: 'tool_result', id: b.tool_use_id, isError: !!b.is_error, text: text.slice(0, 4000) });
      }
    } else if (m.type === 'result') {
      this.finish({
        type: 'done',
        sessionId: m.session_id,
        isError: !!m.is_error,
        subtype: m.subtype,
        cost: m.total_cost_usd,
        denials: (m.permission_denials || []).map((d) => d.tool_name),
        error: m.is_error ? (m.result || m.subtype) : null,
      });
    }
  }

  finish(ev) {
    if (this.finished) return;
    this.finished = true;
    this.emit(ev);
  }

  fail(msg) {
    this.finish({ type: 'done', isError: true, error: msg });
  }

  cancel() {
    if (this.finished || !this.child.pid) return;
    this.cancelled = true;
    if (process.platform === 'win32') execFile('taskkill', ['/pid', String(this.child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    else this.child.kill('SIGTERM');
  }
}

module.exports = { Run, versionOf, MODES, MODELS };
