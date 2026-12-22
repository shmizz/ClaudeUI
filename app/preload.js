const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
const names = [
  'win:min', 'win:max', 'win:close', 'open:url', 'open:folder',
  'settings:get', 'settings:set',
  'chats:list', 'chats:save', 'chats:pickFolder',
  'claude:version', 'claude:send', 'claude:cancel',
  'google:status', 'google:setClient', 'google:signIn', 'google:signOut',
  'cal:calendars', 'cal:events', 'cal:create', 'cal:update', 'cal:respond', 'cal:quickAdd', 'cal:delete',
  'tasks:lists', 'tasks:list', 'tasks:add', 'tasks:done', 'tasks:delete',
  'mail:labels', 'mail:unread', 'mail:threads', 'mail:thread', 'mail:modify', 'mail:trash', 'mail:untrash', 'mail:pickFiles',
  'mail:send', 'mail:draft', 'mail:saveAttachment', 'mail:openAttachment', 'open:showItem',
  'maps:getKey', 'maps:setKey', 'notify',
  'google:use', 'mail:drafts', 'mail:getDraft', 'mail:deleteDraft', 'mail:createLabel', 'mail:signature', 'mail:setSignature',
  'mail:filters', 'mail:createFilter', 'mail:deleteFilter', 'mail:pollAll', 'mail:snooze',
  'queue:list', 'queue:send', 'queue:cancel', 'win:badge', 'mail:view', 'clip:write', 'mail:bulk', 'mail:count', 'mail:catCounts',
];
const api = {};
for (const n of names) api[n] = call(n);

api.on = (channel, fn) => {
  if (!['claude:event', 'win:state', 'notify:click', 'queue:changed'].includes(channel)) return () => {};
  const h = (_e, data) => fn(data);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('desk', api);
