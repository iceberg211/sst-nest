import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Todo as TodoModel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTodoDto } from './dto/create-todo.dto';
import { UpdateTodoDto } from './dto/update-todo.dto';

@Injectable()
export class TodoService {
  constructor(private readonly prisma: PrismaService) {}

  create(createTodoDto: CreateTodoDto): Promise<TodoModel> {
    const data: Prisma.TodoCreateInput = {
      title: createTodoDto.title,
      completed: createTodoDto.completed ?? false,
    };

    return this.prisma.todo.create({ data });
  }

  findAll(): Promise<TodoModel[]> {
    return this.prisma.reader.todo.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string): Promise<TodoModel> {
    const todo = await this.prisma.reader.todo.findUnique({ where: { id } });

    if (!todo) {
      throw new NotFoundException(`Todo ${id} 不存在`);
    }

    return todo;
  }

  async update(id: string, updateTodoDto: UpdateTodoDto): Promise<TodoModel> {
    await this.ensureExists(id);

    const data: Prisma.TodoUpdateInput = {
      ...(updateTodoDto.title !== undefined
        ? { title: updateTodoDto.title }
        : {}),
      ...(updateTodoDto.completed !== undefined
        ? { completed: updateTodoDto.completed }
        : {}),
    };

    return this.prisma.todo.update({ where: { id }, data });
  }

  async remove(id: string): Promise<{ id: string }> {
    await this.ensureExists(id);
    await this.prisma.todo.delete({ where: { id } });
    return { id };
  }

  private async ensureExists(id: string): Promise<void> {
    const exists = await this.prisma.reader.todo.findUnique({ where: { id } });
    if (!exists) {
      throw new NotFoundException(`Todo ${id} 不存在`);
    }
  }
}
