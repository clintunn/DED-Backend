import { Injectable } from '@nestjs/common';
import { CreateActionDto } from './dto/create-action.dto';
import { UpdateActionDto } from './dto/update-action.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtUser } from 'src/auth/types/jwt-user';

@Injectable()
export class ActionService {
  constructor(private readonly prisma: PrismaService) {}
  // async create(createActionDto: CreateActionDto) {
  //   return 'This action adds a new action';
  // }

  async findAll() {
    return this.prisma.actionType.findMany({
    });
  }
}
