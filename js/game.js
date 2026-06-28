// Utility Functions
const rad = (x) => x * Math.PI / 180;
const deg = (x) => x * 180 / Math.PI;

function haversineDistance(coords1, coords2) {
  const R = 6371; // Earth radius in km
  const lon1 = coords1[0], lat1 = coords1[1];
  const lon2 = coords2[0], lat2 = coords2[1];

  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);

  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function getBearing(coords1, coords2) {
  const lon1 = rad(coords1[0]), lat1 = rad(coords1[1]);
  const lon2 = rad(coords2[0]), lat2 = rad(coords2[1]);

  const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);

  let brng = deg(Math.atan2(y, x));
  brng = (brng + 360) % 360;

  const compassBrackets = ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "N"];
  const compassIndex = Math.round(brng / 45);

  return {
    angle: brng,
    label: compassBrackets[compassIndex]
  };
}

function getDistanceColor(distance) {
  const maxDist = 15000;
  let ratio = 1 - Math.min(distance / maxDist, 1);
  // Red (far) -> Yellow -> Green (close)
  return d3.interpolateRgbBasis(["#ef4444", "#eab308", "#10b981"])(ratio);
}

class GeoFusionGame {
  constructor() {
    this.state = {
      phase: 1, // 1: Country, 2: Capital, 3: Neighbors/Continent
      targetCountry: null,
      countryGuesses: [],
      capitalGuesses: [],
      neighborGuesses: [],
      correctNeighbors: [],
      maxCountryAttempts: 10,
      maxCapitalAttempts: 5,
      maxNeighborAttempts: 0,
      isContinentMode: false,
      hintUsed1: false,
      hintUsed2: false,
      hintUsed3: false,
      gameOver: false,
      wonCapital: false
    };

    // Fallback centers if topojson fails
    COUNTRIES_DB.forEach(c => {
      if (!c.geoCenter) c.geoCenter = [0, 0]; // Will be populated by globe.js
    });

    this.globe = new GlobeRenderer("globe-container");

    const btnStart = document.getElementById("btn-start");
    btnStart.textContent = "Inizia partita";
    btnStart.disabled = false;
    this.bindEvents();
  }

  initGame() {
    document.getElementById("welcome-screen").classList.add("hidden");
    document.getElementById("game-screen").classList.remove("hidden");

    const capitalInline = document.getElementById("capital-inline");
    const neighborInline = document.getElementById("neighbor-inline");
    capitalInline.classList.add("hidden");
    capitalInline.classList.remove("flex");
    neighborInline.classList.add("hidden");
    neighborInline.classList.remove("flex");

    document.getElementById("guess-input").disabled = false;
    document.getElementById("capital-input").disabled = false;
    document.getElementById("neighbor-input").disabled = false;

    document.getElementById("result-modal").classList.add("hidden");

    this.globe.resize();

    document.getElementById("phase-badge").textContent = "Fase 1: Nazione";

    const validCountries = COUNTRIES_DB.filter(c => c.geoCenter && (c.geoCenter[0] !== 0 || c.geoCenter[1] !== 0));
    if (validCountries.length === 0) {
      this.state.targetCountry = COUNTRIES_DB[Math.floor(Math.random() * COUNTRIES_DB.length)];
    } else {
      this.state.targetCountry = validCountries[Math.floor(Math.random() * validCountries.length)];
    }

    console.log("Target (cheat):", this.state.targetCountry.country, this.state.targetCountry.capital);

    this.state.phase = 1;
    this.state.countryGuesses = [];
    this.state.capitalGuesses = [];
    this.state.neighborGuesses = [];
    this.state.correctNeighbors = [];
    this.state.hintUsed1 = false;
    this.state.hintUsed2 = false;
    this.state.hintUsed3 = false;
    this.state.gameOver = false;
    this.state.wonCapital = false;

    this.globe.resetColors();

    this.updateUI();

    document.getElementById("guesses-body").innerHTML = "";
    document.getElementById("empty-guesses").classList.remove("hidden");

    // Reset hints
    document.getElementById("hint-banner").classList.add("hidden");
    document.getElementById("btn-hint").disabled = false;
    document.getElementById("capital-hint-banner").classList.add("hidden");
    document.getElementById("btn-capital-hint").disabled = false;
    document.getElementById("neighbor-hint-banner").classList.add("hidden");
    document.getElementById("btn-neighbor-hint").disabled = false;

    document.getElementById("guess-input").value = "";
    document.getElementById("capital-input").value = "";
    document.getElementById("neighbor-input").value = "";
    document.getElementById("capital-guesses-list").innerHTML = "";
    document.getElementById("neighbor-guesses-list").innerHTML = "";
    document.getElementById("capital-attempts").textContent = "0";
    document.getElementById("neighbor-attempts-left").textContent = "0";
    document.getElementById("neighbor-progress").textContent = "0/0";
    document.getElementById("guess-input").focus();
  }

  bindEvents() {
    // Welcome
    document.getElementById("btn-start").addEventListener("click", () => this.initGame());
    document.getElementById("btn-new-game").addEventListener("click", () => this.initGame());
    document.getElementById("btn-play-again").addEventListener("click", () => this.initGame());

    // Phase 1
    const countryInput = document.getElementById("guess-input");
    const countryBtn = document.getElementById("btn-guess");

    countryInput.addEventListener("input", (e) => this.handleAutocomplete(e.target.value, 1));
    countryInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !countryBtn.disabled) this.makeCountryGuess(countryInput.value);
    });
    countryBtn.addEventListener("click", () => this.makeCountryGuess(countryInput.value));

    document.getElementById("btn-hint").addEventListener("click", () => {
      this.state.hintUsed1 = true;
      document.getElementById("hint-text").textContent = this.state.targetCountry.clueFact;
      document.getElementById("hint-banner").classList.remove("hidden");
      document.getElementById("btn-hint").disabled = true;
    });

    // Phase 2
    const capitalInput = document.getElementById("capital-input");
    const capitalBtn = document.getElementById("btn-capital-guess");

    capitalInput.addEventListener("input", (e) => this.handleAutocomplete(e.target.value, 2));
    capitalInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !capitalBtn.disabled) this.makeCapitalGuess(capitalInput.value);
    });
    capitalBtn.addEventListener("click", () => this.makeCapitalGuess(capitalInput.value));

    document.getElementById("btn-capital-hint").addEventListener("click", () => {
      this.state.hintUsed2 = true;
      const cap = this.state.targetCountry.capital;
      document.getElementById("capital-hint-text").textContent = `Inizia per: ${cap.charAt(0).toUpperCase()}...`;
      document.getElementById("capital-hint-banner").classList.remove("hidden");
      document.getElementById("btn-capital-hint").disabled = true;
    });

    // Phase 3
    const neighborInput = document.getElementById("neighbor-input");
    const neighborBtn = document.getElementById("btn-neighbor-guess");

    neighborInput.addEventListener("input", (e) => this.handleAutocomplete(e.target.value, 3));
    neighborInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !neighborBtn.disabled) this.makeNeighborGuess(neighborInput.value);
    });
    neighborBtn.addEventListener("click", () => this.makeNeighborGuess(neighborInput.value));

    document.getElementById("btn-neighbor-hint").addEventListener("click", () => {
      this.state.hintUsed3 = true;
      let hintStr = "";
      if (this.state.isContinentMode) {
        hintStr = `Inizia per: ${this.state.targetCountry.continent.charAt(0).toUpperCase()}...`;
      } else {
        const targetNeighbors = this.state.targetCountry.neighbors || [];
        const missing = targetNeighbors.filter(n => !this.state.correctNeighbors.includes(n));
        hintStr = "Passa il mouse sugli stati sul globo per vedere le iniziali mancanti.";
        this.globe.enableHoverLabels();
        this.globe.showMissingInitials(missing);
      }
      document.getElementById("neighbor-hint-text").textContent = hintStr;
      document.getElementById("neighbor-hint-banner").classList.remove("hidden");
      document.getElementById("btn-neighbor-hint").disabled = true;
    });

    // Close autocompletes
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#search-wrapper")) document.getElementById("autocomplete-list").classList.add("hidden");
      if (!e.target.closest("#capital-search-wrapper")) document.getElementById("capital-autocomplete").classList.add("hidden");
      if (!e.target.closest("#neighbor-search-wrapper")) document.getElementById("neighbor-autocomplete").classList.add("hidden");
    });
  }

  handleAutocomplete(query, phase) {
    query = query.toLowerCase().trim();
    let listId, btnId, matches = [];

    if (phase === 1) {
      listId = "autocomplete-list";
      btnId = "btn-guess";
      matches = COUNTRIES_DB.filter(c =>
        c.country.toLowerCase().startsWith(query) &&
        !this.state.countryGuesses.find(g => g.id === c.id)
      );
    } else if (phase === 2) {
      listId = "capital-autocomplete";
      btnId = "btn-capital-guess";
      matches = COUNTRIES_DB.filter(c =>
        c.capital.toLowerCase().startsWith(query) &&
        !this.state.capitalGuesses.find(g => g.name.toLowerCase() === c.capital.toLowerCase())
      );
    } else {
      listId = "neighbor-autocomplete";
      btnId = "btn-neighbor-guess";
      if (this.state.isContinentMode) {
        const continents = ["Africa", "Asia", "Europa", "Nord America", "Sud America", "Oceania"];
        matches = continents.filter(c => c.toLowerCase().startsWith(query))
          .map(c => ({ country: c, continent: '' }));
      } else {
        matches = COUNTRIES_DB.filter(c =>
          c.country.toLowerCase().startsWith(query) &&
          !this.state.neighborGuesses.find(g => g.name.toLowerCase() === c.country.toLowerCase())
        );
      }
    }

    const listEl = document.getElementById(listId);
    const btnEl = document.getElementById(btnId);

    if (query.length < 1) {
      listEl.classList.add("hidden");
      btnEl.disabled = true;
      return;
    }

    matches = matches.slice(0, 5); // Max 5 suggestions

    if (matches.length > 0) {
      listEl.innerHTML = matches.map(c => `
        <div class="ac-item" data-id="${c.id || ''}" data-name="${phase === 2 ? c.capital : c.country}">
          <span class="ac-name">${phase === 2 ? c.capital : c.country}</span>
          <span class="ac-continent">${c.continent || ''}</span>
        </div>
      `).join("");

      listEl.querySelectorAll(".ac-item").forEach(item => {
        item.addEventListener("click", () => {
          const name = item.getAttribute("data-name");
          const inputEl = document.getElementById(phase === 1 ? "guess-input" : phase === 2 ? "capital-input" : "neighbor-input");
          inputEl.value = name;
          listEl.classList.add("hidden");
          btnEl.disabled = false;

          if (phase === 1) this.makeCountryGuess(name);
          else if (phase === 2) this.makeCapitalGuess(name);
          else this.makeNeighborGuess(name);
        });
      });

      listEl.classList.remove("hidden");

      const exactMatch = matches.find(c => (phase === 2 ? c.capital : c.country).toLowerCase() === query);
      btnEl.disabled = !exactMatch;
    } else {
      listEl.classList.add("hidden");
      btnEl.disabled = true;
    }
  }

  makeCountryGuess(name) {
    if (this.state.gameOver || this.state.phase !== 1) return;

    const guessedCountry = COUNTRIES_DB.find(c => c.country.toLowerCase() === name.toLowerCase());
    if (!guessedCountry) return;
    if (this.state.countryGuesses.find(g => g.id === guessedCountry.id)) return;

    document.getElementById("guess-input").value = "";
    document.getElementById("autocomplete-list").classList.add("hidden");
    document.getElementById("btn-guess").disabled = true;

    const target = this.state.targetCountry;

    const center1 = guessedCountry.geoCenter || [0, 0];
    const center2 = target.geoCenter || [0, 0];

    const distance = haversineDistance(center1, center2);
    const bearing = getBearing(center1, center2);
    const isNeighbor = target.neighbors.includes(guessedCountry.country);
    const sameContinent = target.continent === guessedCountry.continent;
    const isCorrect = guessedCountry.id === target.id;

    const color = isCorrect ? "#10b981" : getDistanceColor(distance);

    const guessData = {
      ...guessedCountry,
      distance,
      bearing,
      isNeighbor,
      sameContinent,
      isCorrect,
      color
    };

    this.state.countryGuesses.unshift(guessData);

    // Recolor ALL guesses on the globe so none are missing
    this.state.countryGuesses.forEach(g => {
      this.globe.colorCountry(g.id, g.color);
    });

    this.globe.focusCountry(guessedCountry.id);

    this.renderCountryGuesses();
    this.updateUI();

    if (isCorrect) {
      setTimeout(() => this.startCapitalPhase(), 2000);
    } else if (this.state.countryGuesses.length >= this.state.maxCountryAttempts) {
      this.globe.colorCountry(target.id, "#ef4444");
      this.globe.focusCountry(target.id);
      setTimeout(() => this.showResult(false, 1), 2000);
    }
  }

  renderCountryGuesses() {
    const tbody = document.getElementById("guesses-body");
    const empty = document.getElementById("empty-guesses");

    if (this.state.countryGuesses.length > 0) {
      empty.classList.add("hidden");
    }

    tbody.innerHTML = this.state.countryGuesses.map((g, i) => `
      <tr class="guess-row ${i === 0 ? 'animate-slide-in' : ''}" style="background-color: ${g.isCorrect ? 'rgba(16, 185, 129, 0.05)' : 'transparent'}">
        <td class="text-zinc-600">${this.state.countryGuesses.length - i}</td>
        <td class="font-medium text-zinc-100 flex items-center gap-3">
          <div class="w-2 h-2 rounded-sm" style="background-color: ${g.color}"></div>
          ${g.country}
        </td>
        <td class="text-right font-mono text-zinc-300">${g.isCorrect ? '0' : g.distance.toLocaleString()} km</td>
        <td class="text-center">
          ${g.isCorrect ? '—' : `<div class="dir-arrow" style="transform: rotate(${g.bearing.angle}deg)">↑</div> <span class="text-xs ml-1 text-zinc-500">${g.bearing.label}</span>`}
        </td>
        <td class="text-center">
          ${g.isCorrect ? '—' : `<span class="${g.isNeighbor ? 'badge-yes' : 'badge-no'}">${g.isNeighbor ? 'Si' : 'No'}</span>`}
        </td>
        <td class="text-center">
          ${g.isCorrect ? '—' : `<span class="${g.sameContinent ? 'badge-yes' : 'badge-no'}">${g.sameContinent ? 'Si' : 'No'}</span>`}
        </td>
      </tr>
    `).join("");
  }

  startCapitalPhase() {
    this.state.phase = 2;
    document.getElementById("phase-badge").textContent = "Fase 2: Capitale";

    document.getElementById("guess-input").disabled = true;
    document.getElementById("btn-guess").disabled = true;

    document.getElementById("capital-country-name").textContent = this.state.targetCountry.country;

    // Reset globe and show only the correct target country
    this.globe.resetColors();
    this.globe.colorCountry(this.state.targetCountry.id, "#10b981");
    this.globe.focusCountry(this.state.targetCountry.id);

    const capitalInline = document.getElementById("capital-inline");
    capitalInline.classList.remove("hidden");
    capitalInline.classList.add("flex");

    document.getElementById("capital-input").focus();
    capitalInline.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    this.updateUI();
  }

  makeCapitalGuess(name) {
    if (this.state.gameOver || this.state.phase !== 2) return;

    const targetCapital = this.state.targetCountry.capital;
    const isCorrect = name.toLowerCase() === targetCapital.toLowerCase();

    this.state.capitalGuesses.unshift({ name, isCorrect });

    document.getElementById("capital-input").value = "";
    document.getElementById("capital-autocomplete").classList.add("hidden");
    document.getElementById("btn-capital-guess").disabled = true;

    this.renderCapitalGuesses();
    this.updateUI();

    if (isCorrect) {
      setTimeout(() => this.startNeighborPhase(true), 1000);
    } else if (this.state.capitalGuesses.length >= this.state.maxCapitalAttempts) {
      setTimeout(() => this.startNeighborPhase(false), 1500);
    }
  }

  renderCapitalGuesses() {
    const list = document.getElementById("capital-guesses-list");
    list.innerHTML = this.state.capitalGuesses.map(g => `
      <div class="capital-guess-item ${g.isCorrect ? 'capital-guess-correct' : 'capital-guess-wrong'} animate-slide-in">
        <span>${g.name}</span>
        <span>${g.isCorrect ? 'Corretto' : 'Errato'}</span>
      </div>
    `).join("");
  }

  startNeighborPhase(wonCapital) {
    this.state.wonCapital = wonCapital;

    const neighbors = this.state.targetCountry.neighbors || [];
    this.state.phase = 3;
    this.state.isContinentMode = (neighbors.length === 0);

    document.getElementById("phase-badge").textContent = "Fase 3: " + (this.state.isContinentMode ? "Continente" : "Confini");

    document.getElementById("capital-input").disabled = true;
    document.getElementById("btn-capital-guess").disabled = true;

    const neighborInline = document.getElementById("neighbor-inline");
    neighborInline.classList.remove("hidden");
    neighborInline.classList.add("flex");

    if (this.state.isContinentMode) {
      this.state.maxNeighborAttempts = 3;
      document.getElementById("neighbor-title").innerHTML = `Continente di <span class="text-zinc-100 font-medium">${this.state.targetCountry.country}</span>`;
      document.getElementById("neighbor-input").placeholder = "Cerca un continente...";
    } else {
      this.state.maxNeighborAttempts = neighbors.length + 3;
      document.getElementById("neighbor-title").innerHTML = `Confini di <span class="text-zinc-100 font-medium">${this.state.targetCountry.country}</span> (<span class="text-zinc-100 font-medium">${neighbors.length}</span> totali)`;
      document.getElementById("neighbor-input").placeholder = "Cerca una nazione confinante...";
    }

    // Focus globe on target country at start of neighbor phase
    this.globe.focusCountry(this.state.targetCountry.id);

    this.renderNeighborGuesses();
    this.updateUI();
    document.getElementById("neighbor-input").focus();
    neighborInline.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  makeNeighborGuess(name) {
    if (this.state.gameOver || this.state.phase !== 3) return;

    let isCorrect = false;

    if (this.state.isContinentMode) {
      isCorrect = (name.toLowerCase() === this.state.targetCountry.continent.toLowerCase());
      if (isCorrect && !this.state.correctNeighbors.includes(name)) {
        this.state.correctNeighbors.push(name);
      }
    } else {
      const targetNeighbors = this.state.targetCountry.neighbors || [];
      isCorrect = targetNeighbors.some(n => n.toLowerCase() === name.toLowerCase());

      if (isCorrect && !this.state.correctNeighbors.includes(name)) {
        this.state.correctNeighbors.push(name);
        // Color correct neighbor on globe (green)
        const cInfo = COUNTRIES_DB.find(c => c.country.toLowerCase() === name.toLowerCase());
        if (cInfo) {
          this.globe.colorCountry(cInfo.id, "#10b981");
          this.globe.focusCountry(cInfo.id);
        }
      } else if (!isCorrect) {
        // Color wrong neighbor on globe (dark orange)
        const cInfo = COUNTRIES_DB.find(c => c.country.toLowerCase() === name.toLowerCase());
        if (cInfo) {
          this.globe.colorCountry(cInfo.id, "#ea580c"); // Orange-600
          this.globe.focusCountry(cInfo.id);
        }
      }
    }

    this.state.neighborGuesses.unshift({ name, isCorrect });

    document.getElementById("neighbor-input").value = "";
    document.getElementById("neighbor-autocomplete").classList.add("hidden");
    document.getElementById("btn-neighbor-guess").disabled = true;

    // Update hint labels on globe if hint was active
    if (this.state.hintUsed3 && !this.state.isContinentMode) {
      const missing = (this.state.targetCountry.neighbors || []).filter(n => !this.state.correctNeighbors.includes(n));
      this.globe.showMissingInitials(missing);
    }

    this.renderNeighborGuesses();
    this.updateUI();

    const targetCount = this.state.isContinentMode ? 1 : (this.state.targetCountry.neighbors || []).length;
    if (this.state.correctNeighbors.length === targetCount) {
      setTimeout(() => this.showResult(true, 3), 1000);
    } else if (this.state.neighborGuesses.length >= this.state.maxNeighborAttempts) {
      setTimeout(() => this.showResult(false, 3), 1500);
    }
  }

  renderNeighborGuesses() {
    const list = document.getElementById("neighbor-guesses-list");
    list.innerHTML = this.state.neighborGuesses.map(g => `
      <div class="capital-guess-item ${g.isCorrect ? 'capital-guess-correct' : 'capital-guess-wrong'} animate-slide-in">
        <span>${g.name}</span>
        <span>${g.isCorrect ? 'Esatto' : 'Sbagliato'}</span>
      </div>
    `).join("");
  }

  updateUI() {
    if (this.state.phase === 1) {
      document.getElementById("attempts-count").textContent = this.state.countryGuesses.length;
      document.getElementById("attempts-max").textContent = this.state.maxCountryAttempts;
    } else if (this.state.phase === 2) {
      document.getElementById("capital-attempts").textContent = this.state.capitalGuesses.length;
    } else if (this.state.phase === 3) {
      const remaining = this.state.maxNeighborAttempts - this.state.neighborGuesses.length;
      document.getElementById("neighbor-attempts-left").textContent = remaining;

      const total = this.state.isContinentMode ? 1 : (this.state.targetCountry.neighbors || []).length;
      document.getElementById("neighbor-progress").textContent = `${this.state.correctNeighbors.length}/${total}`;
    }
  }

  showResult(won, phase) {
    this.state.gameOver = true;
    const modal = document.getElementById("result-modal");

    let title, subtitle, details;
    const target = this.state.targetCountry;

    if (phase === 1) {
      title = "Tentativi esauriti";
      subtitle = "Non sei riuscito a individuare la nazione in tempo.";
    } else if (phase === 3) {
      if (won) {
        title = "Vittoria Totale";
        subtitle = "Hai completato la sfida!";
      } else {
        title = "Vittoria Parziale";
        subtitle = "Non hai trovato tutte le informazioni secondarie.";
      }
    }

    details = `
      <div class="flex justify-between border-b border-zinc-800 pb-2 mb-2">
        <span class="text-zinc-500">Nazione</span>
        <span class="font-medium text-zinc-100">${target.country}</span>
      </div>
      <div class="flex justify-between border-b border-zinc-800 pb-2 mb-2">
        <span class="text-zinc-500">Capitale</span>
        <span class="font-medium ${this.state.wonCapital ? 'text-emerald-500' : 'text-zinc-100'}">${target.capital}</span>
      </div>
      <div class="flex justify-between border-b border-zinc-800 pb-2 mb-2">
        <span class="text-zinc-500">Confini</span>
        <span class="font-medium text-zinc-100">${target.neighbors.length > 0 ? target.neighbors.join(', ') : 'Nessuno (Isola)'}</span>
      </div>
      <div class="flex justify-between pb-2 mb-4">
        <span class="text-zinc-500">Continente</span>
        <span class="font-medium text-zinc-100">${target.continent}</span>
      </div>
    `;

    document.getElementById("result-title").textContent = title;
    document.getElementById("result-subtitle").textContent = subtitle;
    document.getElementById("result-details").innerHTML = details;

    modal.classList.remove("hidden");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.geoGame = new GeoFusionGame();
});