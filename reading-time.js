// Fills in [data-reading-time] from the words in the article body.
// 238 words per minute is the average silent reading speed of adults for English
// non-fiction (Brysbaert, 2019, a meta-analysis of 190 studies).
(function () {
  const WORDS_PER_MINUTE = 238;
  const body = document.querySelector(".prose");
  const label = document.querySelector("[data-reading-time]");
  if (!body || !label) return;

  // Skip tokens with no letter or digit, such as a lone dash or "#".
  const words = body.innerText.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  label.textContent = `${(words / WORDS_PER_MINUTE).toFixed(1)} minutes read`;
})();
