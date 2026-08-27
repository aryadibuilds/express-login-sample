jest.mock('express-validator', () => ({ validationResult: jest.fn() }));

const { validationResult } = require('express-validator');
const validate = require('../src/middleware/validate');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

describe('middleware/validate', () => {
  it('calls next() and sends nothing when there are no errors', () => {
    validationResult.mockReturnValue({ isEmpty: () => true });
    const res = mockRes();
    const next = jest.fn();

    validate({}, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('responds 422 with field/message pairs when validation failed', () => {
    validationResult.mockReturnValue({
      isEmpty: () => false,
      array: () => [
        { path: 'email', msg: 'A valid email address is required' },
        { path: 'password', msg: 'Password must be at least 8 characters long' },
      ],
    });
    const res = mockRes();
    const next = jest.fn();

    validate({}, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Validation failed',
      details: [
        { field: 'email', message: 'A valid email address is required' },
        { field: 'password', message: 'Password must be at least 8 characters long' },
      ],
    });
  });
});
