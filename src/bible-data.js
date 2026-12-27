// Libros de la Biblia: abreviatura y grupo (para la grilla de colores)
window.BIBLE_META = (function () {
  const names = ['Génesis','Éxodo','Levítico','Números','Deuteronomio','Josué','Jueces','Rut','1 Samuel','2 Samuel','1 Reyes','2 Reyes','1 Crónicas','2 Crónicas','Esdras','Nehemías','Ester','Job','Salmos','Proverbios','Eclesiastés','Cantares','Isaías','Jeremías','Lamentaciones','Ezequiel','Daniel','Oseas','Joel','Amós','Abdías','Jonás','Miqueas','Nahúm','Habacuc','Sofonías','Hageo','Zacarías','Malaquías','Mateo','Marcos','Lucas','Juan','Hechos','Romanos','1 Corintios','2 Corintios','Gálatas','Efesios','Filipenses','Colosenses','1 Tesalonicenses','2 Tesalonicenses','1 Timoteo','2 Timoteo','Tito','Filemón','Hebreos','Santiago','1 Pedro','2 Pedro','1 Juan','2 Juan','3 Juan','Judas','Apocalipsis'];
  const abbr = ['Gn','Ex','Lv','Nm','Dt','Jos','Jue','Rt','1Sm','2Sm','1Re','2Re','1Cr','2Cr','Esd','Ne','Est','Job','Sal','Pr','Ecl','Cant','Is','Jr','Lam','Ez','Dn','Os','Jl','Am','Ab','Jon','Mi','Na','Ha','So','Hag','Za','Ml','Mt','Mc','Lc','Jn','Hch','Rom','1Co','2Co','Gal','Ef','Fil','Col','1Tes','2Tes','1Tim','2Tim','Ti','Flm','Heb','St','1Pe','2Pe','1Jn','2Jn','3Jn','Jud','Ap'];
  // Grupos: ley, históricos, poéticos, profetas, evangelios, hechos, epístolas, apocalipsis
  const group = n => n <= 5 ? 0 : n <= 17 ? 1 : n <= 22 ? 2 : n <= 39 ? 3 : n <= 43 ? 4 : n === 44 ? 5 : n <= 65 ? 6 : 7;
  const colors = ['#7a4a22', '#d9822b', '#c62828', '#8e2c8a', '#3949ab', '#0b8bb0', '#128a55', '#7cb342'];
  return { names, abbr, group, colors };
})();
