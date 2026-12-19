const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
const names = [
  'win:min', 'win:max', 'win:close', 'open:url', 'open:folder',
  'settings:get', 'settings:set',
  'chats:list', 'chats:save', 'chats:pickFolder',
  'claude:version', 'claude:send', 'claude:cancel',
  'google:status', 'google:setClient', 'google:signIn', 'google:signOut',
  'cal:events', 'cal:quickAdd', 'cal:delete',
  'tasks:lists', 'tasks:list', 'tasks:add', 'tasks:done', 'tasks:delete',
  'mail:inbox', 'mail:get', 'mail:modify', 'mail:send',
];
const api = {};
for (const n of names) api[n] = call(n);

api.on = (channel, fn) => {
  if (!['claude:event', 'win:state'].includes(channel)) return () => {};
  const h = (_e, data) => fn(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('desk', api);
