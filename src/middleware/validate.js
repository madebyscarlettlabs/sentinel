const { z } = require('zod');

// Strong password policy: 10+ chars with upper, lower, number and symbol.
const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password is too long')
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[0-9]/, 'Password needs a number')
  .regex(/[^A-Za-z0-9]/, 'Password needs a symbol');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Name is too short').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(255),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: passwordSchema,
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  newPassword: passwordSchema,
});

function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) {
        fields[issue.path.join('.') || 'body'] = issue.message;
      }
      return res.status(400).json({ error: 'Validation failed', fields });
    }
    req.body = result.data;
    next();
  };
}

module.exports = {
  validate, registerSchema, loginSchema, passwordSchema, changePasswordSchema,
  forgotPasswordSchema, resetPasswordSchema,
};
