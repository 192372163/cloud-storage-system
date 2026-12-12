import AppError from '../utils/AppError.js';

export function validate(schema, property = 'body') {
  return (req, res, next) => {
    const source = property === 'body' && req[property] === undefined ? {} : req[property];
    const { error, value } = schema.validate(source, {
      abortEarly: false,
      allowUnknown: true,
      stripUnknown: true,
      convert: true
    });
    if (error) {
      return next(new AppError(
        error.details.map((detail) => detail.message).join('; '),
        400,
        'VALIDATION_ERROR'
      ));
    }
    req[property] = value;
    next();
  };
}
