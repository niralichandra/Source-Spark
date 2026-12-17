// Escapes user input so it is matched literally inside a RegExp / MongoDB $regex.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = escapeRegex;
