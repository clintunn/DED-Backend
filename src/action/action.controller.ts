import { Controller, Get, Post, Body, Patch, Param, Delete, HttpStatus } from '@nestjs/common';
import { ActionService } from './action.service';
import { CreateActionDto } from './dto/create-action.dto';
import { UpdateActionDto } from './dto/update-action.dto';
import { ApiResponse } from 'src/lib/helpers/api-response';

@Controller('action')
export class ActionController {
  constructor(private readonly actionService: ActionService) {}

  // @Post()
  // create(@Body() createActionDto: CreateActionDto) {
  //   return this.actionService.create(createActionDto);
  // }

  @Get()
  async findAll() {
    try {
      const result = await this.actionService.findAll();
      return ApiResponse.success(result);
    } catch (error) {
      return ApiResponse.error(error.message, HttpStatus.BAD_REQUEST, error.stack);
    }
  }

  // @Get(':id')
  // findOne(@Param('id') id: string) {
  //   return this.actionService.findOne(+id);
  // }

  // @Patch(':id')
  // update(@Param('id') id: string, @Body() updateActionDto: UpdateActionDto) {
  //   return this.actionService.update(+id, updateActionDto);
  // }

  // @Delete(':id')
  // remove(@Param('id') id: string) {
  //   return this.actionService.remove(+id);
  // }
}
