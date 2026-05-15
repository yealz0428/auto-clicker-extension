// 监听 alarm 触发，执行点击
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== 'autoClickerAlarm') return;

  chrome.storage.local.get(['autoClickerState'], (result) => {
    const state = result.autoClickerState;
    if (!state || !state.running) return;

    // 注入并执行点击
    performClick(state);
  });
});

// 监听来自 popup 的消息
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'start') {
    startClicker(msg);
  } else if (msg.action === 'stop') {
    chrome.alarms.clear('autoClickerAlarm');
  }
});

function startClicker(config) {
  // 立即执行第一次点击
  chrome.storage.local.get(['autoClickerState'], (result) => {
    const state = result.autoClickerState;
    if (state && state.running) {
      performClick(state);
    }
  });

  // 设置 21 分钟定时器
  chrome.alarms.create('autoClickerAlarm', {
    periodInMinutes: config.intervalMinutes || 21
  });
}

function performClick(state) {
  if (!state.tabId || state.targetX === null || state.targetY === null) return;

  chrome.scripting.executeScript({
    target: { tabId: state.tabId },
    func: doClick,
    args: [state.targetX, state.targetY]
  }).catch(() => {
    // tab 可能已关闭，尝试获取当前活动 tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        state.tabId = tabs[0].id;
        chrome.storage.local.set({ autoClickerState: state });
        chrome.scripting.executeScript({
          target: { tabId: tabs[0].id },
          func: doClick,
          args: [state.targetX, state.targetY]
        }).catch(() => {});
      }
    });
  });
}

// 注入到页面执行的点击函数
function doClick(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return;

  // 触发完整的鼠标事件序列
  const events = ['mousedown', 'mouseup', 'click'];
  for (const type of events) {
    el.dispatchEvent(new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0
    }));
  }

  // 显示点击反馈
  const indicator = document.createElement('div');
  indicator.style.cssText = `
    position: fixed;
    left: ${x - 12}px;
    top: ${y - 12}px;
    width: 24px;
    height: 24px;
    border: 2px solid #a6e3a1;
    border-radius: 50%;
    z-index: 2147483647;
    pointer-events: none;
    animation: autoClickerPing 0.8s ease-out forwards;
  `;

  const style = document.createElement('style');
  style.textContent = `
    @keyframes autoClickerPing {
      0% { transform: scale(0.5); opacity: 1; }
      100% { transform: scale(2); opacity: 0; }
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(indicator);

  setTimeout(() => {
    indicator.remove();
    style.remove();
  }, 900);
}
