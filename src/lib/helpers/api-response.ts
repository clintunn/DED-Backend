import { HttpStatus } from '@nestjs/common';

export class ApiResponse {
  static success<T>(
    data: T,
    message = 'Success',
    statusCode: number = HttpStatus.OK,
  ) {
    return {
      statusCode,
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    };
  }

  static created<T>(data: T, message = 'Resource created') {
    return {
      statusCode: HttpStatus.CREATED,
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    };
  }

  static noContent(message = 'No content') {
    return {
      statusCode: HttpStatus.NO_CONTENT,
      success: true,
      message,
      data: null,
      timestamp: new Date().toISOString(),
    };
  }

  static error(
    message = 'An error occurred',
    statusCode: number = HttpStatus.BAD_REQUEST,
    errors?: any,
  ) {
    return {
      statusCode,
      success: false,
      message,
      errors,
      timestamp: new Date().toISOString(),
    };
  }

  static unauthorized(message = 'Unauthorized') {
    return this.error(message, HttpStatus.UNAUTHORIZED);
  }

  static forbidden(message = 'Forbidden') {
    return this.error(message, HttpStatus.FORBIDDEN);
  }

  static notFound(message = 'Not Found') {
    return this.error(message, HttpStatus.NOT_FOUND);
  }

  static serverError(message = 'Internal Server Error') {
    return this.error(message, HttpStatus.INTERNAL_SERVER_ERROR);
  }
}
