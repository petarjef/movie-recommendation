// The STAFF ONLY door: it opens with a creak, and the admin page is behind it
(() => {
  const door = document.getElementById("door");
  const picture = document.querySelector(".film img");

  door.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab or window opens without waiting
    e.preventDefault();
    if (door.classList.contains("open")) return;
    door.style.setProperty("--picture", `url("${picture.currentSrc}")`); // the wide or the tall one
    door.classList.add("open");
    audio.door();
    setTimeout(() => (location.href = door.href), 1420); // after the last part of the sound
  });

  addEventListener("pageshow", () => door.classList.remove("open")); // closed again after the Back button
})();
