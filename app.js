(function () {
  "use strict";

  const config = window.APP_CONFIG;
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  const sessionKey = "moje-punkty-session";
  const maxPoints = 99999;
  let token = localStorage.getItem(sessionKey);
  let username = "";
  let authMode = "login";
  let state = { points: 0, tasks: [], rewards: [], history: [] };

  const authScreen = document.getElementById("authScreen");
  const appShell = document.getElementById("appShell");
  const authForm = document.getElementById("authForm");
  const authError = document.getElementById("authError");
  const authSwitch = document.getElementById("authSwitch");
  const toastEl = document.getElementById("toast");
  const taskForm = document.getElementById("taskForm");
  const rewardForm = document.getElementById("rewardForm");
  let toastTimer;

  function normalize(value) { return value.trim().toLowerCase(); }
  function errorMessage(error) { return error?.message || error?.details || "Wystąpił nieoczekiwany błąd."; }
  function escapeHtml(value) { const node = document.createElement("div"); node.textContent = value; return node.innerHTML; }
  function uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }
  function formatDate(value) { return new Intl.DateTimeFormat("pl-PL", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)); }

  function toast(message, actionLabel, actionCallback) {
    toastEl.replaceChildren();
    const messageEl = document.createElement("span");
    messageEl.textContent = message;
    toastEl.appendChild(messageEl);
    if (actionLabel && actionCallback) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "toast-action";
      action.textContent = actionLabel;
      action.addEventListener("click", () => {
        toastEl.classList.remove("show");
        Promise.resolve(actionCallback()).catch(error => toast(errorMessage(error)));
      });
      toastEl.appendChild(action);
    }
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), actionCallback ? 5000 : 2200);
  }

  function setLoggedIn(loggedIn) {
    authScreen.classList.toggle("hidden", loggedIn);
    appShell.classList.toggle("hidden", !loggedIn);
    document.body.classList.toggle("app-page", loggedIn);
  }

  async function loadState() {
    const { data, error } = await client.rpc("custom_load_state", { p_token: token });
    if (error) throw error;
    if (!data || data.error) throw new Error(data?.error || "Sesja wygasła.");
    username = data.username || "";
    state = {
      points: Math.min(maxPoints, Math.max(0, Number(data.points) || 0)),
      tasks: Array.isArray(data.tasks) ? data.tasks.map(task => ({
        ...task,
        points: Math.min(maxPoints, Math.max(1, Number(task.points) || 1))
      })) : [],
      rewards: Array.isArray(data.rewards) ? data.rewards.map(reward => ({
        ...reward,
        cost: Math.min(maxPoints, Math.max(1, Number(reward.cost) || 1)),
        redeemed: Math.max(0, Number(reward.redeemed) || 0)
      })) : [],
      history: Array.isArray(data.history) ? data.history : []
    };
  }

  async function saveState() {
    const { data, error } = await client.rpc("custom_save_state", {
      p_token: token,
      p_points: Math.min(maxPoints, Math.max(0, state.points)),
      p_tasks: state.tasks,
      p_rewards: state.rewards,
      p_history: state.history
    });
    if (error) throw error;
    if (!data || data.error) throw new Error(data?.error || "Nie udało się zapisać.");
  }

  function render() {
    document.getElementById("pointsBalance").textContent = state.points.toLocaleString("pl-PL");
    document.getElementById("accountName").textContent = username;
    renderTasks();
    renderRewards();
    renderHistory();
  }

  function renderTasks() {
    const list = document.getElementById("tasksList");
    if (!state.tasks.length) { list.innerHTML = '<div class="empty">Nie masz jeszcze zadań. Dodaj pierwsze zadanie.</div>'; return; }
    list.innerHTML = state.tasks.map(task => `
      <article class="item-card"><div><h3>${escapeHtml(task.name)}</h3><span class="points-label points-with-arrow">+${Number(task.points).toLocaleString("pl-PL")}<img class="level-up-arrow" src="assets/level-up-arrow.png" alt=""></span>
      ${task.completed ? `<div class="task-count">Wykonano: ${task.completed}×</div>` : ""}</div>
      <div class="card-actions"><button class="icon-button" type="button" data-edit-task="${task.id}">✎</button><button class="icon-button" type="button" data-delete-task="${task.id}">×</button></div>
      <div class="task-buttons">
        <button class="complete-button" type="button" data-complete-task="${task.id}">Wykonane</button>
        <button class="undo-button" type="button" data-undo-task="${task.id}" ${(task.completed || 0) < 1 ? "disabled" : ""}>Cofnij</button>
      </div></article>`).join("");
  }

  function renderRewards() {
    const list = document.getElementById("rewardsList");
    if (!state.rewards.length) { list.innerHTML = '<div class="empty">Nie masz jeszcze nagród. Dodaj pierwszą nagrodę.</div>'; return; }
    list.innerHTML = state.rewards.map(reward => `
      <article class="item-card"><div><h3>${escapeHtml(reward.name)}</h3><span class="points-label points-with-arrow">${Number(reward.cost).toLocaleString("pl-PL")}<img class="level-up-arrow" src="assets/level-up-arrow.png" alt=""></span></div>
      <div class="card-actions"><button class="icon-button" type="button" data-edit-reward="${reward.id}">✎</button><button class="icon-button" type="button" data-delete-reward="${reward.id}">×</button></div>
      <div class="task-buttons">
        <button class="complete-button" type="button" data-redeem="${reward.id}" ${state.points < reward.cost ? "disabled" : ""}>Odbierz</button>
        <button class="undo-button" type="button" data-undo-reward="${reward.id}" ${(reward.redeemed || 0) < 1 ? "disabled" : ""}>Cofnij</button>
      </div></article>`).join("");
  }

  function renderHistory() {
    const list = document.getElementById("historyList");
    if (!state.history.length) { list.innerHTML = '<div class="empty">Historia jest pusta.</div>'; return; }
    list.innerHTML = state.history.map(entry => `<div class="history-item"><span>${escapeHtml(entry.text)}</span><strong class="${entry.amount > 0 ? "positive" : "negative"} history-with-arrow">${entry.amount > 0 ? "+" : ""}${entry.amount}<img class="level-up-arrow" src="assets/level-up-arrow.png" alt=""></strong><time datetime="${entry.date}">${formatDate(entry.date)}</time></div>`).join("");
  }

  function addHistory(text, amount, taskId, rewardId) {
    const entry = { id: uid(), text, amount, date: new Date().toISOString(), ...(taskId ? { taskId } : {}), ...(rewardId ? { rewardId } : {}) };
    state.history.unshift(entry);
    state.history = state.history.slice(0, 100);
    return entry;
  }

  function resetTaskForm() {
    taskForm.reset();
    document.getElementById("taskId").value = "";
    document.getElementById("taskSubmit").textContent = "Dodaj zadanie";
  }

  function resetRewardForm() {
    rewardForm.reset();
    document.getElementById("rewardId").value = "";
    document.getElementById("rewardSubmit").textContent = "Dodaj nagrodę";
  }

  document.querySelectorAll("#taskPoints, #rewardCost").forEach(input => {
    input.addEventListener("keydown", event => {
      const isDigit = /^[0-9]$/.test(event.key);
      if (!isDigit) return;

      const selectedLength = Math.abs((input.selectionEnd || 0) - (input.selectionStart || 0));
      const currentLength = input.value.replace(/\D/g, "").length;
      if (currentLength - selectedLength >= 5) event.preventDefault();
    });

    input.addEventListener("paste", event => {
      const pasted = (event.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "");
      const selectedLength = Math.abs((input.selectionEnd || 0) - (input.selectionStart || 0));
      if (input.value.replace(/\D/g, "").length - selectedLength + pasted.length > 5) {
        event.preventDefault();
      }
    });

    input.addEventListener("input", () => {
      const digits = input.value.replace(/\D/g, "").slice(0, 5);
      input.value = digits === "" ? "" : String(Math.min(Number(digits), maxPoints));
    });
  });

  authSwitch.addEventListener("click", () => {
    authMode = authMode === "login" ? "signup" : "login";
    document.querySelector(".auth-card h1").textContent = authMode === "login" ? "Zaloguj się" : "Utwórz konto";
    document.getElementById("authSubmit").textContent = authMode === "login" ? "Zaloguj się" : "Zarejestruj się";
    authSwitch.textContent = authMode === "login" ? "Nie masz konta? Zarejestruj się" : "Masz konto? Zaloguj się";
    document.getElementById("authUsername").placeholder = "np. Jan_Nowak";
    authError.textContent = "";
  });

  authForm.addEventListener("submit", async event => {
    event.preventDefault();
    authError.textContent = "";
    const name = normalize(document.getElementById("authUsername").value);
    const password = document.getElementById("authPassword").value;
    if (name === "jan_nowak") {
      authError.textContent = "To przykład gamoniu!";
      return;
    }
    if (name.length < 3 || !/^[a-z0-9_-]+$/.test(name)) {
      authError.textContent = "Nazwa musi mieć 3 znaki i może zawierać litery, cyfry, _ i -.";
      return;
    }
    if (password.length < 6) { authError.textContent = "Hasło musi mieć co najmniej 6 znaków."; return; }

    const rpcName = authMode === "login" ? "custom_login" : "custom_register";
    const { data, error } = await client.rpc(rpcName, { p_username: name, p_password: password });
    if (error) { authError.textContent = errorMessage(error); return; }
    if (!data || data.error || !data.token) { authError.textContent = data?.error || "Nie udało się rozpocząć sesji."; return; }
    token = data.token;
    localStorage.setItem(sessionKey, token);
    try { await loadState(); setLoggedIn(true); render(); }
    catch (loadError) { authError.textContent = errorMessage(loadError); }
  });

  document.getElementById("signOut").addEventListener("click", () => {
    localStorage.removeItem(sessionKey);
    token = null;
    setLoggedIn(false);
  });

  document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.remove("active"));
    document.querySelectorAll(".panel").forEach(panel => panel.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`${tab.dataset.tab}-panel`).classList.add("active");
  }));

  document.getElementById("showTaskForm").addEventListener("click", () => { resetTaskForm(); taskForm.classList.toggle("hidden"); });
  document.getElementById("showRewardForm").addEventListener("click", () => { resetRewardForm(); rewardForm.classList.toggle("hidden"); });
  document.querySelectorAll("[data-cancel]").forEach(button => button.addEventListener("click", () => { button.dataset.cancel === "task" ? resetTaskForm() : resetRewardForm(); button.closest("form").classList.add("hidden"); }));

  taskForm.addEventListener("submit", async event => {
    event.preventDefault();
    const id = document.getElementById("taskId").value;
    const name = document.getElementById("taskName").value.trim();
    const points = Number(document.getElementById("taskPoints").value);
    if (!name || points < 1 || points > maxPoints) return;
    if (id) { const task = state.tasks.find(item => item.id === id); if (task) Object.assign(task, { name, points }); }
    else state.tasks.unshift({ id: uid(), name, points, completed: 0 });
    taskForm.classList.add("hidden");
    try { await saveState(); render(); toast(id ? "Zadanie zaktualizowane" : "Zadanie dodane"); } catch (error) { toast(errorMessage(error)); }
  });

  rewardForm.addEventListener("submit", async event => {
    event.preventDefault();
    const id = document.getElementById("rewardId").value;
    const name = document.getElementById("rewardName").value.trim();
    const cost = Number(document.getElementById("rewardCost").value);
    if (!name || cost < 1 || cost > maxPoints) return;
    if (id) { const reward = state.rewards.find(item => item.id === id); if (reward) Object.assign(reward, { name, cost }); }
    else state.rewards.unshift({ id: uid(), name, cost, redeemed: 0 });
    rewardForm.classList.add("hidden");
    try { await saveState(); render(); toast(id ? "Nagroda zaktualizowana" : "Nagroda dodana"); } catch (error) { toast(errorMessage(error)); }
  });

  document.getElementById("tasksList").addEventListener("click", async event => {
    const complete = event.target.closest("[data-complete-task]");
    if (complete) {
      const task = state.tasks.find(item => item.id === complete.dataset.completeTask);
      if (!task) return;
      const previousCompleted = task.completed || 0;
      const previousPoints = state.points;
      const awardedPoints = Math.min(task.points, maxPoints - previousPoints);
      task.completed = previousCompleted + 1;
      state.points = Math.min(maxPoints, previousPoints + task.points);
      const historyEntry = addHistory(`Wykonano: ${task.name}`, awardedPoints, task.id);
      try {
        await saveState();
        render();
        toast("Brawo udało ci się!");
      } catch (error) {
        task.completed = previousCompleted;
        state.points = previousPoints;
        state.history = state.history.filter(item => item.id !== historyEntry.id);
        render();
        toast(errorMessage(error));
      }
      return;
    }
    const undo = event.target.closest("[data-undo-task]");
    if (undo) {
      const task = state.tasks.find(item => item.id === undo.dataset.undoTask);
      if (!task || (task.completed || 0) < 1) return;
      const previousCompleted = task.completed || 0;
      const previousPoints = state.points;
      let historyIndex = state.history.findIndex(item => item.taskId === task.id);
      if (historyIndex === -1) {
        historyIndex = state.history.findIndex(item => item.text === `Wykonano: ${task.name}` && item.amount === task.points);
      }
      const historyEntry = historyIndex !== -1 ? state.history[historyIndex] : null;
      task.completed = Math.max(0, previousCompleted - 1);
      state.points = Math.max(0, state.points - (historyEntry ? historyEntry.amount : task.points));
      if (historyIndex !== -1) state.history.splice(historyIndex, 1);
      try {
        await saveState();
        render();
        toast("Wykonanie cofnięte");
      } catch (error) {
        task.completed = previousCompleted;
        state.points = previousPoints;
        if (historyEntry) state.history.splice(historyIndex, 0, historyEntry);
        render();
        toast(errorMessage(error));
      }
      return;
    }
    const edit = event.target.closest("[data-edit-task]");
    if (edit) {
      const task = state.tasks.find(item => item.id === edit.dataset.editTask);
      document.getElementById("taskId").value = task.id; document.getElementById("taskName").value = task.name; document.getElementById("taskPoints").value = task.points;
      document.getElementById("taskSubmit").textContent = "Zapisz"; taskForm.classList.remove("hidden"); return;
    }
    const remove = event.target.closest("[data-delete-task]");
    if (remove && confirm("Usunąć to zadanie?")) { state.tasks = state.tasks.filter(item => item.id !== remove.dataset.deleteTask); try { await saveState(); render(); } catch (error) { toast(errorMessage(error)); } }
  });

  document.getElementById("rewardsList").addEventListener("click", async event => {
    const redeem = event.target.closest("[data-redeem]");
    if (redeem) {
      const reward = state.rewards.find(item => item.id === redeem.dataset.redeem);
      if (!reward || state.points < reward.cost) return;
      const previousPoints = state.points;
      const previousRedeemed = reward.redeemed || 0;
      state.points -= reward.cost;
      reward.redeemed = (reward.redeemed || 0) + 1;
      const historyEntry = addHistory(`Odebrano: ${reward.name}`, -reward.cost, null, reward.id);
      try { await saveState(); render(); toast("Nagroda odebrana"); }
      catch (error) {
        state.points = previousPoints;
        reward.redeemed = previousRedeemed;
        state.history = state.history.filter(item => item.id !== historyEntry.id);
        render();
        toast(errorMessage(error));
      }
      return;
    }
    const undoReward = event.target.closest("[data-undo-reward]");
    if (undoReward) {
      const reward = state.rewards.find(item => item.id === undoReward.dataset.undoReward);
      if (!reward || (reward.redeemed || 0) < 1) return;
      let historyIndex = state.history.findIndex(item => item.rewardId === reward.id);
      if (historyIndex === -1) {
        historyIndex = state.history.findIndex(item => item.text === `Odebrano: ${reward.name}` && item.amount === -reward.cost);
      }
      const historyEntry = historyIndex !== -1 ? state.history[historyIndex] : null;
      const previousPoints = state.points;
      const previousRedeemed = reward.redeemed || 0;
      reward.redeemed = Math.max(0, previousRedeemed - 1);
      state.points = Math.min(maxPoints, state.points + reward.cost);
      if (historyIndex !== -1) state.history.splice(historyIndex, 1);
      try { await saveState(); render(); toast("Odbiór nagrody cofnięty"); }
      catch (error) {
        reward.redeemed = previousRedeemed;
        state.points = previousPoints;
        if (historyEntry) state.history.splice(historyIndex, 0, historyEntry);
        render();
        toast(errorMessage(error));
      }
      return;
    }
    const edit = event.target.closest("[data-edit-reward]");
    if (edit) {
      const reward = state.rewards.find(item => item.id === edit.dataset.editReward);
      document.getElementById("rewardId").value = reward.id; document.getElementById("rewardName").value = reward.name; document.getElementById("rewardCost").value = reward.cost;
      document.getElementById("rewardSubmit").textContent = "Zapisz"; rewardForm.classList.remove("hidden"); return;
    }
    const remove = event.target.closest("[data-delete-reward]");
    if (remove && confirm("Usunąć tę nagrodę?")) { state.rewards = state.rewards.filter(item => item.id !== remove.dataset.deleteReward); try { await saveState(); render(); } catch (error) { toast(errorMessage(error)); } }
  });

  document.getElementById("clearHistory").addEventListener("click", async () => {
    if (state.history.length && confirm("Wyczyścić historię?")) { state.history = []; try { await saveState(); render(); } catch (error) { toast(errorMessage(error)); } }
  });

  (async () => {
    if (!token) { setLoggedIn(false); return; }
    try { await loadState(); setLoggedIn(true); render(); }
    catch (error) { localStorage.removeItem(sessionKey); token = null; setLoggedIn(false); authError.textContent = errorMessage(error); }
  })();
})();
