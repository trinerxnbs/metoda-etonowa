(function () {
  "use strict";

  const STORAGE_KEY = "moje-punkty-state-v1";
  const defaultState = { points: 0, tasks: [], rewards: [], history: [] };

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return saved && typeof saved === "object"
        ? { ...defaultState, ...saved, tasks: saved.tasks || [], rewards: saved.rewards || [], history: saved.history || [] }
        : { ...defaultState };
    } catch {
      return { ...defaultState };
    }
  }

  let state = loadState();

  const elements = {
    balance: document.getElementById("pointsBalance"),
    tasksList: document.getElementById("tasksList"),
    rewardsList: document.getElementById("rewardsList"),
    historyList: document.getElementById("historyList"),
    taskForm: document.getElementById("taskForm"),
    rewardForm: document.getElementById("rewardForm"),
    toast: document.getElementById("toast")
  };

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    const node = document.createElement("div");
    node.textContent = value;
    return node.innerHTML;
  }

  function formatDate(iso) {
    return new Intl.DateTimeFormat("pl-PL", {
      dateStyle: "short",
      timeStyle: "short"
    }).format(new Date(iso));
  }

  let toastTimer;
  function toast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2200);
  }

  function addHistory(text, amount) {
    state.history.unshift({
      id: uid(),
      text,
      amount,
      date: new Date().toISOString()
    });
    state.history = state.history.slice(0, 100);
  }

  function render() {
    elements.balance.textContent = state.points.toLocaleString("pl-PL");
    renderTasks();
    renderRewards();
    renderHistory();
  }

  function renderTasks() {
    if (!state.tasks.length) {
      elements.tasksList.innerHTML = '<div class="empty">Nie masz jeszcze zadań. Dodaj pierwsze, które chcesz wykonywać regularnie.</div>';
      return;
    }

    elements.tasksList.innerHTML = state.tasks.map(task => `
      <article class="item-card">
        <div>
          <h3>${escapeHtml(task.name)}</h3>
          <span class="points-label">+${Number(task.points).toLocaleString("pl-PL")} pkt</span>
          ${task.completed ? `<div class="task-count">Wykonano: ${task.completed}×</div>` : ""}
        </div>
        <div class="card-actions">
          <button class="icon-button" type="button" data-edit-task="${task.id}" title="Edytuj" aria-label="Edytuj zadanie">✎</button>
          <button class="icon-button" type="button" data-delete-task="${task.id}" title="Usuń" aria-label="Usuń zadanie">×</button>
        </div>
        <button class="complete-button" type="button" data-complete-task="${task.id}">Wykonane</button>
      </article>
    `).join("");
  }

  function renderRewards() {
    if (!state.rewards.length) {
      elements.rewardsList.innerHTML = '<div class="empty">Nie masz jeszcze nagród. Dodaj nagrodę i ustaw jej koszt w punktach.</div>';
      return;
    }

    elements.rewardsList.innerHTML = state.rewards.map(reward => `
      <article class="item-card">
        <div>
          <h3>${escapeHtml(reward.name)}</h3>
          <span class="points-label">${Number(reward.cost).toLocaleString("pl-PL")} pkt</span>
        </div>
        <div class="card-actions">
          <button class="icon-button" type="button" data-edit-reward="${reward.id}" title="Edytuj" aria-label="Edytuj nagrodę">✎</button>
          <button class="icon-button" type="button" data-delete-reward="${reward.id}" title="Usuń" aria-label="Usuń nagrodę">×</button>
        </div>
        <button class="complete-button" type="button" data-redeem="${reward.id}" ${state.points < reward.cost ? "disabled" : ""}>Odbierz</button>
      </article>
    `).join("");
  }

  function renderHistory() {
    if (!state.history.length) {
      elements.historyList.innerHTML = '<div class="empty">Historia jest pusta.</div>';
      return;
    }

    elements.historyList.innerHTML = state.history.map(entry => `
      <div class="history-item">
        <span>${escapeHtml(entry.text)}</span>
        <strong class="${entry.amount > 0 ? "positive" : "negative"}">${entry.amount > 0 ? "+" : ""}${entry.amount} pkt</strong>
        <time datetime="${entry.date}">${formatDate(entry.date)}</time>
      </div>
    `).join("");
  }

  function resetTaskForm() {
    elements.taskForm.reset();
    document.getElementById("taskId").value = "";
    document.getElementById("taskSubmit").textContent = "Dodaj zadanie";
  }

  function resetRewardForm() {
    elements.rewardForm.reset();
    document.getElementById("rewardId").value = "";
    document.getElementById("rewardSubmit").textContent = "Dodaj nagrodę";
  }

  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(item => item.classList.remove("active"));
      document.querySelectorAll(".panel").forEach(panel => panel.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById(`${tab.dataset.tab}-panel`).classList.add("active");
    });
  });

  document.getElementById("showTaskForm").addEventListener("click", () => {
    resetTaskForm();
    elements.taskForm.classList.toggle("hidden");
    if (!elements.taskForm.classList.contains("hidden")) document.getElementById("taskName").focus();
  });

  document.getElementById("showRewardForm").addEventListener("click", () => {
    resetRewardForm();
    elements.rewardForm.classList.toggle("hidden");
    if (!elements.rewardForm.classList.contains("hidden")) document.getElementById("rewardName").focus();
  });

  document.querySelectorAll("[data-cancel]").forEach(button => {
    button.addEventListener("click", () => {
      if (button.dataset.cancel === "task") resetTaskForm();
      else resetRewardForm();
      button.closest("form").classList.add("hidden");
    });
  });

  elements.taskForm.addEventListener("submit", event => {
    event.preventDefault();
    const id = document.getElementById("taskId").value;
    const name = document.getElementById("taskName").value.trim();
    const points = Number(document.getElementById("taskPoints").value);
    if (!name || !Number.isFinite(points) || points < 1) return;

    if (id) {
      const task = state.tasks.find(item => item.id === id);
      if (task) Object.assign(task, { name, points });
      toast("Zadanie zaktualizowane");
    } else {
      state.tasks.push({ id: uid(), name, points, completed: 0 });
      toast("Zadanie dodane");
    }
    resetTaskForm();
    elements.taskForm.classList.add("hidden");
    save();
    render();
  });

  elements.rewardForm.addEventListener("submit", event => {
    event.preventDefault();
    const id = document.getElementById("rewardId").value;
    const name = document.getElementById("rewardName").value.trim();
    const cost = Number(document.getElementById("rewardCost").value);
    if (!name || !Number.isFinite(cost) || cost < 1) return;

    if (id) {
      const reward = state.rewards.find(item => item.id === id);
      if (reward) Object.assign(reward, { name, cost });
      toast("Nagroda zaktualizowana");
    } else {
      state.rewards.push({ id: uid(), name, cost });
      toast("Nagroda dodana");
    }
    resetRewardForm();
    elements.rewardForm.classList.add("hidden");
    save();
    render();
  });

  elements.tasksList.addEventListener("click", event => {
    const complete = event.target.closest("[data-complete-task]");
    if (complete) {
      const task = state.tasks.find(item => item.id === complete.dataset.completeTask);
      if (!task) return;
      task.completed = (task.completed || 0) + 1;
      state.points += task.points;
      addHistory(`Wykonano: ${task.name}`, task.points);
      save();
      render();
      toast(`+${task.points} pkt`);
      return;
    }

    const edit = event.target.closest("[data-edit-task]");
    if (edit) {
      const task = state.tasks.find(item => item.id === edit.dataset.editTask);
      if (!task) return;
      document.getElementById("taskId").value = task.id;
      document.getElementById("taskName").value = task.name;
      document.getElementById("taskPoints").value = task.points;
      document.getElementById("taskSubmit").textContent = "Zapisz";
      elements.taskForm.classList.remove("hidden");
      document.getElementById("taskName").focus();
      return;
    }

    const remove = event.target.closest("[data-delete-task]");
    if (remove && confirm("Usunąć to zadanie?")) {
      state.tasks = state.tasks.filter(item => item.id !== remove.dataset.deleteTask);
      save();
      render();
      toast("Zadanie usunięte");
    }
  });

  elements.rewardsList.addEventListener("click", event => {
    const redeem = event.target.closest("[data-redeem]");
    if (redeem) {
      const reward = state.rewards.find(item => item.id === redeem.dataset.redeem);
      if (!reward || state.points < reward.cost) return;
      if (!confirm(`Odbierać nagrodę „${reward.name}” za ${reward.cost} pkt?`)) return;
      state.points -= reward.cost;
      addHistory(`Odebrano: ${reward.name}`, -reward.cost);
      save();
      render();
      toast("Nagroda odebrana");
      return;
    }

    const edit = event.target.closest("[data-edit-reward]");
    if (edit) {
      const reward = state.rewards.find(item => item.id === edit.dataset.editReward);
      if (!reward) return;
      document.getElementById("rewardId").value = reward.id;
      document.getElementById("rewardName").value = reward.name;
      document.getElementById("rewardCost").value = reward.cost;
      document.getElementById("rewardSubmit").textContent = "Zapisz";
      elements.rewardForm.classList.remove("hidden");
      document.getElementById("rewardName").focus();
      return;
    }

    const remove = event.target.closest("[data-delete-reward]");
    if (remove && confirm("Usunąć tę nagrodę?")) {
      state.rewards = state.rewards.filter(item => item.id !== remove.dataset.deleteReward);
      save();
      render();
      toast("Nagroda usunięta");
    }
  });

  document.getElementById("clearHistory").addEventListener("click", () => {
    if (state.history.length && confirm("Wyczyścić historię?")) {
      state.history = [];
      save();
      render();
      toast("Historia wyczyszczona");
    }
  });

  render();
})();
