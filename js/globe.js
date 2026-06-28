class GlobeRenderer {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.svg = d3.select("#globe-svg");
    this.width = this.container.clientWidth || 400;
    this.height = this.container.clientHeight || 400;
    
    this.baseScale = this.width / 2.1;
    this.currentScale = this.baseScale;
    
    this.projection = d3.geoOrthographic()
      .scale(this.currentScale)
      .translate([this.width / 2, this.height / 2])
      .clipAngle(90);
      
    this.path = d3.geoPath().projection(this.projection);
    
    this.svg.attr("viewBox", `0 0 ${this.width} ${this.height}`);
    
    this.worldGroup = this.svg.append("g");
    
    // Ocean
    this.spherePath = this.worldGroup.append("path")
      .datum({type: "Sphere"})
      .attr("class", "globe-ocean globe-glow")
      .attr("d", this.path);
      
    // Graticule
    const graticule = d3.geoGraticule();
    this.graticulePath = this.worldGroup.append("path")
      .datum(graticule)
      .attr("class", "globe-graticule")
      .attr("d", this.path);
      
    this.countriesGroup = this.worldGroup.append("g").attr("class", "countries");
    
    const sensitivity = 150;
    
    this.drag = d3.drag()
      .on("start", (event) => {
        this.stopAutoRotate();
        this.startRotate = this.projection.rotate();
        this.startX = event.x;
        this.startY = event.y;
      })
      .on("drag", (event) => {
        const dx = event.x - this.startX;
        const dy = event.y - this.startY;
        
        let lambda = this.startRotate[0] + dx * (90 / sensitivity);
        let phi = this.startRotate[1] - dy * (90 / sensitivity);
        
        // Prevents the globe from flipping upside down
        phi = Math.max(-90, Math.min(90, phi));
        
        this.projection.rotate([lambda, phi, 0]);
        this.render();
      });
      
    this.svg.call(this.drag);
    
    // Register wheel directly on DOM node with passive:false so preventDefault works
    this.svg.node().addEventListener("wheel", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const zoomFactor = event.deltaY > 0 ? 0.9 : 1.1;
      this.currentScale *= zoomFactor;
      this.currentScale = Math.max(this.baseScale * 0.5, Math.min(this.currentScale, this.baseScale * 4));
      this.projection.scale(this.currentScale);
      this.render();
    }, { passive: false });
    
    this.autoRotateSpeed = 0.5;
    this.autoRotateTimer = null;
    
    this.countriesData = null;
    this.init();
  }
  
  async init() {
    try {
      // Data is embedded locally in world-topo.js — no network request needed
      const world = WORLD_TOPO;
      this.countriesData = topojson.feature(world, world.objects.countries).features;
      
      // Calculate centroids and store _topoId for reliable path selection later
      this.countriesData.forEach(d => {
        // Try ISO alpha-2 from our manual map first, then try matching by centroid name
        const isoFromMap = this.getIsoById(String(d.id));
        let dbCountry = COUNTRIES_DB.find(c => c.id === isoFromMap);
        
        // Fallback: match by closest centroid using d.properties.name if available
        if (!dbCountry && d.properties && d.properties.name) {
          dbCountry = COUNTRIES_DB.find(c =>
            c.country.toLowerCase() === d.properties.name.toLowerCase()
          );
        }
        
        if (dbCountry) {
          dbCountry.geoCenter = d3.geoCentroid(d);
          dbCountry._topoId = d.id; // numeric id for direct path filtering
        }
      });
      
      // Build reverse lookup: topoId -> isoId for fast repaint in render()
      this._topoToIso = {};
      COUNTRIES_DB.forEach(c => {
        if (c._topoId !== undefined) this._topoToIso[c._topoId] = c.id;
      });
      
      // Color store keyed by ISO id
      this._countryColors = {};
      this._labelVisible = false;
      
      this.drawFlatMap();
      
      this.countriesPaths = this.countriesGroup.selectAll("path")
        .data(this.countriesData)
        .enter().append("path")
        .attr("class", "globe-land")
        .attr("d", this.path)
        .on("mouseover", (event, d) => {
          if (!this._labelVisible) return;
          const isoId = this._topoToIso[d.id];
          const dbCountry = isoId ? COUNTRIES_DB.find(c => c.id === isoId) : null;
          if (dbCountry) {
            const missing = (window.geoGame?.state?.targetCountry?.neighbors || [])
              .filter(n => !(window.geoGame?.state?.correctNeighbors || []).includes(n));
            if (missing.includes(dbCountry.country)) {
              this._tooltip.classed("hidden", false)
                .text(dbCountry.country.charAt(0).toUpperCase() + "...");
            }
          }
        })
        .on("mousemove", (event) => {
          const r = this.container.getBoundingClientRect();
          this._tooltip.style("left", (event.clientX - r.left + 14) + "px")
                       .style("top", (event.clientY - r.top + 14) + "px");
        })
        .on("mouseout", () => {
          this._tooltip.classed("hidden", true);
        });
        
      this.labelsGroup = this.svg.append("g").attr("class", "globe-labels");
      this._tooltip = d3.select("#globe-tooltip");
        
      document.getElementById("globe-loading").classList.add("hidden");
      this.startAutoRotate();
      
      window.dispatchEvent(new Event("globeReady"));
    } catch (e) {
      console.error("Failed to load globe data", e);
    }
  }

  getIsoById(id) {
    // Complete ISO 3166-1 numeric to alpha-2 mapping
    const map = {
      "4":"AF","8":"AL","12":"DZ","20":"AD","24":"AO","28":"AG","32":"AR","36":"AU","40":"AT",
      "31":"AZ","44":"BS","48":"BH","50":"BD","52":"BB","112":"BY","56":"BE","84":"BZ","204":"BJ",
      "64":"BT","68":"BO","70":"BA","72":"BW","76":"BR","96":"BN","100":"BG","854":"BF","108":"BI",
      "132":"CV","116":"KH","120":"CM","124":"CA","140":"CF","144":"LK","148":"TD","152":"CL",
      "156":"CN","170":"CO","174":"KM","180":"CD","178":"CG","188":"CR","191":"HR","192":"CU",
      "196":"CY","203":"CZ","208":"DK","262":"DJ","212":"DM","214":"DO","218":"EC","818":"EG",
      "222":"SV","226":"GQ","232":"ER","233":"EE","748":"SZ","231":"ET","242":"FJ","246":"FI",
      "250":"FR","266":"GA","270":"GM","268":"GE","276":"DE","288":"GH","300":"GR","308":"GD",
      "320":"GT","324":"GN","624":"GW","328":"GY","332":"HT","340":"HN","348":"HU","356":"IN",
      "360":"ID","364":"IR","368":"IQ","372":"IE","376":"IL","380":"IT","388":"JM","392":"JP",
      "400":"JO","398":"KZ","404":"KE","296":"KI","408":"KP","410":"KR","414":"KW","417":"KG",
      "418":"LA","422":"LB","426":"LS","430":"LR","434":"LY","438":"LI","440":"LT","442":"LU",
      "450":"MG","454":"MW","458":"MY","462":"MV","466":"ML","470":"MT","584":"MH","478":"MR",
      "480":"MU","484":"MX","583":"FM","498":"MD","492":"MC","496":"MN","504":"MA","508":"MZ",
      "516":"NA","520":"NR","524":"NP","528":"NL","540":"NC","554":"NZ","558":"NI","562":"NE",
      "566":"NG","578":"NO","512":"OM","586":"PK","585":"PW","591":"PA","598":"PG","600":"PY",
      "604":"PE","608":"PH","616":"PL","620":"PT","630":"PR","634":"QA","642":"RO","643":"RU",
      "646":"RW","659":"KN","662":"LC","670":"VC","882":"WS","674":"SM","678":"ST","682":"SA",
      "686":"SN","694":"SL","703":"SK","705":"SI","090":"SB","706":"SO","710":"ZA","724":"ES",
      "144":"LK","729":"SD","740":"SR","752":"SE","756":"CH","760":"SY","762":"TJ","764":"TH",
      "626":"TL","768":"TG","776":"TO","780":"TT","788":"TN","792":"TR","795":"TM","798":"TV",
      "800":"UG","804":"UA","784":"AE","826":"GB","840":"US","858":"UY","860":"UZ","548":"VU",
      "862":"VE","704":"VN","887":"YE","894":"ZM","716":"ZW","010":"AQ",
      // extra common ones
      "036":"AU","076":"BR","096":"BN","116":"KH","132":"CV","148":"TD","180":"CD"
    };
    return map[String(id)] || map[id.padStart ? id.padStart(3,'0') : id] || id;
  }
  
  render() {
    if (this.spherePath) this.spherePath.attr("d", this.path);
    if (this.graticulePath) this.graticulePath.attr("d", this.path);
    if (this.countriesPaths) {
      this.countriesPaths.attr("d", this.path);
      // Repaint stored colors using the fast _topoToIso lookup
      if (this._countryColors && this._topoToIso) {
        this.countriesPaths.each((d, i, nodes) => {
          const isoId = this._topoToIso[d.id];
          const col = isoId && this._countryColors[isoId];
          if (col) d3.select(nodes[i]).style("fill", col);
        });
      }
    }
    this.updateLabels();
  }
  
  resize() {
    if (this.container.clientWidth === 0) return;
    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;
    
    // Store old ratio to maintain zoom during resize
    const zoomRatio = this.currentScale / this.baseScale;
    
    this.baseScale = this.width / 2.1;
    this.currentScale = this.baseScale * zoomRatio;
    
    this.projection
      .scale(this.currentScale)
      .translate([this.width / 2, this.height / 2]);
    this.svg.attr("viewBox", `0 0 ${this.width} ${this.height}`);
    this.render();
  }
  
  startAutoRotate() {
    if (this.autoRotateTimer) return;
    this.autoRotateTimer = d3.timer(() => {
      const rot = this.projection.rotate();
      this.projection.rotate([rot[0] + this.autoRotateSpeed, rot[1], rot[2]]);
      this.render();
    });
  }
  
  stopAutoRotate() {
    if (this.autoRotateTimer) {
      this.autoRotateTimer.stop();
      this.autoRotateTimer = null;
    }
  }
  
  focusCountry(isoId) {
    const dbCountry = COUNTRIES_DB.find(c => c.id === isoId);
    if (!dbCountry || !dbCountry.geoCenter) return;
    
    // Rotate globe to center the country
    const center = dbCountry.geoCenter;
    
    // Keep latitude tilt between -20 and 20 so the globe stays upright.
    // This prevents countries like Russia from wrapping weirdly around the pole.
    const targetLat = -Math.max(-20, Math.min(20, center[1]));
    
    d3.transition().duration(1000).tween("rotate", () => {
      const r = d3.interpolate(this.projection.rotate(), [-center[0], targetLat]);
      return (t) => {
        this.projection.rotate(r(t));
        this.render();
      };
    });
  }
  
  showMissingInitials(missingNeighbors) {
    this.labelsGroup.selectAll(".neighbor-label").remove();
    if (!missingNeighbors || missingNeighbors.length === 0) return;
    
    const dbMatches = missingNeighbors.map(n => COUNTRIES_DB.find(c => c.country === n)).filter(c => c && c.geoCenter);
    
    this.labelsGroup.selectAll(".neighbor-label")
      .data(dbMatches)
      .enter()
      .append("text")
      .attr("class", "neighbor-label")
      .attr("text-anchor", "middle")
      .attr("alignment-baseline", "middle")
      .style("fill", "#10b981") // Emerald color for missing initials
      .style("font-size", "20px")
      .style("font-weight", "bold")
      .style("text-shadow", "0px 0px 4px #000, 0px 0px 4px #000") // Black outline
      .style("pointer-events", "none")
      .text("");
      
    this.updateLabels();
  }
  
  updateLabels() {
    if (!this.labelsGroup) return;
    
    const rot = this.projection.rotate();
    const centerLon = -rot[0];
    const centerLat = -rot[1];
    
    this.labelsGroup.selectAll(".neighbor-label").attr("transform", d => {
        const proj = this.projection(d.geoCenter);
        if (!proj) return "translate(-1000,-1000)";
        
        // Calculate distance from projection center to hide labels on the back of the globe
        const dist = d3.geoDistance([centerLon, centerLat], d.geoCenter);
        if (dist > Math.PI / 2) return "translate(-1000,-1000)"; // It's behind the globe
        
        return `translate(${proj[0]}, ${proj[1]})`;
    });
  }
  
  colorCountry(isoId, color) {
    if (!this._countryColors) this._countryColors = {};
    this._countryColors[isoId] = color;
    
    // Find the db entry to get the _topoId, then filter paths by that numeric id
    const dbCountry = COUNTRIES_DB.find(c => c.id === isoId);
    if (dbCountry && dbCountry._topoId !== undefined && this.countriesPaths) {
      this.countriesPaths
        .filter(d => d.id === dbCountry._topoId)
        .style("fill", color);
    }
  }
  
  enableHoverLabels() {
    this._labelVisible = true;
  }
  
  disableHoverLabels() {
    this._labelVisible = false;
    if (this._tooltip) this._tooltip.classed("hidden", true);
  }
  
  resetColors() {
    if (!this.countriesPaths) return;
    this._countryColors = {};
    this._labelVisible = false;
    this.countriesPaths.style("fill", null); // revert to CSS class
    if (this.labelsGroup) {
      this.labelsGroup.selectAll(".neighbor-label").remove();
    }
  }
  
  drawFlatMap() {
    const svg = d3.select("#welcome-map-svg");
    if(svg.empty()) return;
    const width = svg.node().clientWidth || 800;
    const height = svg.node().clientHeight || 400;
    
    // Use equirectangular for flat background map
    const flatProjection = d3.geoEquirectangular()
        .scale(width / 6.5)
        .translate([width / 2, height / 2]);
        
    const flatPath = d3.geoPath().projection(flatProjection);
    
    svg.selectAll("path")
        .data(this.countriesData)
        .enter()
        .append("path")
        .attr("d", flatPath)
        .attr("fill", "none")
        .attr("stroke", "#3f3f46") // zinc-700
        .attr("stroke-width", 0.5)
        .attr("opacity", 0.6);
  }
}