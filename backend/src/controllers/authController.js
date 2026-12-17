const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { env } = require('../config/env');
const User = require('../models/User');
const { conflict, unauthorized } = require('../utils/httpError');

const BCRYPT_ROUNDS = 12;
// Compared against when the email does not exist, so both failure paths take the same time
// and response timing does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('timing-safe-placeholder', BCRYPT_ROUNDS);

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'A valid email is required' }));

const registerSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(1, 'Name is required').max(80, 'Name is too long'),
  email,
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(128),
});

const createToken = (userId) =>
  jwt.sign({}, env.JWT_SECRET, { subject: String(userId), expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });

const avatarFor = (name) => `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`;

const toPublicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  avatar: user.avatar || avatarFor(user.name),
  createdAt: user.createdAt,
});

const register = async (req, res) => {
  const { name, email: userEmail, password } = req.validated.body;

  if (await User.exists({ email: userEmail })) {
    throw conflict('An account with this email already exists');
  }

  let user;
  try {
    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
    user = await User.create({ name, email: userEmail, password: hashed, avatar: avatarFor(name) });
  } catch (error) {
    // Two simultaneous sign-ups with the same email: the unique index rejects the second.
    if (error.code === 11000) throw conflict('An account with this email already exists');
    throw error;
  }

  res.status(201).json({ token: createToken(user._id), user: toPublicUser(user) });
};

const login = async (req, res) => {
  const { email: userEmail, password } = req.validated.body;

  const user = await User.findOne({ email: userEmail }).select('+password');
  const isMatch = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);

  if (!user || !isMatch) {
    throw unauthorized('Invalid email or password');
  }

  res.json({ token: createToken(user._id), user: toPublicUser(user) });
};

const me = async (req, res) => {
  res.json({ user: toPublicUser(req.user) });
};

module.exports = { register, login, me, registerSchema, loginSchema, BCRYPT_ROUNDS };
