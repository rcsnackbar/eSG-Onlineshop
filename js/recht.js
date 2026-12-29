/* Impressum und Datenschutz: nur zeigen, was im Shop wirklich eingeschaltet ist */
import { CONFIG } from "./config.js";
if (!CONFIG.FORMSPREE_ID) document.getElementById("formspree")?.remove();
if (CONFIG.VERSCHENKEN) document.querySelectorAll(".nur-geschenk").forEach(x => x.classList.remove("hidden"));
if (!document.querySelector("main mark:not(#entwurf mark)")) document.getElementById("entwurf").remove();   // alles ausgefüllt
